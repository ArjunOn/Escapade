import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

async function until(check, label = "condition") {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await wait(250);
  }
  throw new Error('Browser fixture timed out: ' + label);
}

export async function verifyOfflineBrowser(browserPath, origin, stopApp, startApp, fixture) {
  const profile = await mkdtemp(join(tmpdir(), 'escapade-browser-'));
  const browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], {
    windowsHide: true, stdio: 'ignore',
  });
  let launchError;
  browser.once('error', error => { launchError = error; });
  let socket;
  try {
    const port = await until(async () => {
      if (launchError) throw new Error('Could not launch Chromium', { cause: launchError });
      if (browser.exitCode !== null || browser.signalCode !== null) {
        throw new Error('Chromium exited before opening DevTools: ' + (browser.exitCode ?? browser.signalCode));
      }
      try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]; }
      catch { return null; }
    }, 'Chromium DevTools port');
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    const target = targets.find(item => item.type === 'page');
    assert.ok(target);
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let nextId = 0;
    let weatherNetworkRequests = 0;
    const commands = new Map();
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.method === 'Network.requestWillBeSent' &&
          message.params.request.url.startsWith('https://api.open-meteo.com/')) weatherNetworkRequests++;
      const command = commands.get(message.id);
      if (!command) return;
      commands.delete(message.id);
      clearTimeout(command.timer);
      if (message.error) command.reject(new Error(message.error.message));
      else command.resolve(message.result);
    });
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => { commands.delete(id); reject(new Error(method + ' timed out')); }, 10000);
      commands.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
    async function evaluate(expression, sessionId) {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result?.value;
    }

    async function verifyGermanTimestamp(selector, options, label) {
      await evaluate(`Object.defineProperty(navigator, "languages", { configurable: true, value: ["de-DE"] });
        window.dispatchEvent(new Event("languagechange"));`);
      try {
        await until(() => evaluate(`(() => {
          const time = ${selector};
          return Boolean(time?.dateTime && time.textContent ===
            new Date(time.dateTime).toLocaleString("de-DE", ${JSON.stringify(options)}));
        })()`), label);
      } finally {
        await evaluate(`delete navigator.languages; window.dispatchEvent(new Event("languagechange"));`);
      }
    }

    const setBrowserLanguage = async acceptLanguage => send('Network.setUserAgentOverride', {
      userAgent: await evaluate('navigator.userAgent'), acceptLanguage,
    });
    await setBrowserLanguage('en-US');
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    const installWeatherFixture = `(() => {
      window.plannerWeatherRequests = [];
      const original = window.fetch.bind(window);
      window.fetch = (input, options) => {
        if (!String(input).startsWith("https://api.open-meteo.com/")) return original(input, options);
        const url = new URL(input);
        window.plannerWeatherRequests.push({
          latitude: url.searchParams.get("latitude"), longitude: url.searchParams.get("longitude"),
          credentials: options?.credentials, referrerPolicy: options?.referrerPolicy,
          cache: options?.cache, redirect: options?.redirect,
        });
        return Promise.resolve(Response.json({daily: {
          time: ["2026-11-31", "2026-11-26"], weather_code: [63, 63], temperature_2m_max: [10, 10], temperature_2m_min: [3, 3],
          precipitation_probability_max: [75, 75],
        }}));
      };
    })()`;
    await send('Page.navigate', { url: origin + '/login' });
    await until(() => evaluate('Boolean(navigator.serviceWorker?.controller)'));
    assert.equal(await evaluate(`new Promise(resolve => {
      const timer = setTimeout(() => resolve(false), 2000);
      document.addEventListener("securitypolicyviolation", event => {
        if (event.effectiveDirective !== "connect-src" || event.blockedURI !== "data") return;
        clearTimeout(timer);
        resolve(true);
      }, { once: true });
      fetch("data:text/plain,connection-fixture").catch(() => {});
    })`), true, 'Chromium enforces the production connection policy');
    assert.equal(await evaluate(`new Promise(resolve => {
      const button = document.createElement("button");
      button.setAttribute("onclick", "this.dataset.executed = 'yes'");
      const timer = setTimeout(() => resolve(false), 2000);
      document.addEventListener("securitypolicyviolation", event => {
        if (event.effectiveDirective !== "script-src-attr") return;
        clearTimeout(timer);
        resolve(button.dataset.executed !== "yes");
      }, { once: true });
      document.body.append(button);
      button.click();
      button.remove();
    })`), true, 'Chromium blocks inline event handlers');
    assert.equal(await evaluate(`new Promise(resolve => {
      const script = document.createElement("script");
      script.textContent = "document.body.dataset.unapprovedScript = 'ran'";
      const timer = setTimeout(() => resolve(false), 2000);
      document.addEventListener("securitypolicyviolation", event => {
        if (event.effectiveDirective !== "script-src-elem") return;
        clearTimeout(timer);
        resolve(document.body.dataset.unapprovedScript !== "ran");
      }, { once: true });
      document.body.append(script);
      script.remove();
    })`), true, 'Chromium blocks inline scripts without the document nonce');
    const cached = await evaluate('caches.open("escapade-offline-v2").then(c => c.keys()).then(rows => rows.map(r => new URL(r.url).pathname))');
    assert.deepEqual(cached, ['/offline.html']);
    const cachedFallbackHeaders = await evaluate(`caches.match('/offline.html').then(response => ({
      policy: response.headers.get('content-security-policy'), referrer: response.headers.get('referrer-policy'),
    }))`);
    assert.match(cachedFallbackHeaders.policy, /default-src 'none'/);
    assert.equal(cachedFallbackHeaders.referrer, 'no-referrer');

    await stopApp();
    await send('Page.navigate', { url: origin + '/planner' });
    await until(() => evaluate('document.title === "Escapade is offline"'));
    assert.match(await evaluate('document.body.innerText'), /Reconnect to open your synced planner/);
    await startApp();
    await send('Page.navigate', { url: origin + '/login' });
    await until(() => evaluate('location.pathname === "/login" && document.readyState === "complete" && document.title !== "Escapade is offline"'));
    console.log('Verified Chromium offline navigation, a public-only cache, and online recovery.');

    await send('Page.navigate', { url: origin + '/discover' });
    await until(() => evaluate('location.pathname === "/discover" && document.body.textContent.includes("You’re browsing as a guest")'),
      'public read-only guest discovery');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(\'nav[aria-label="Main"] a\')].map(link => link.getAttribute("href"))'), ['/discover']);
    assert.equal(await evaluate('document.querySelectorAll(\'nav[aria-label="Quick access"]\').length'), 0);
    assert.equal(await evaluate('document.querySelectorAll(\'button[aria-label="Save event"], button[aria-label="Remove from saved events"], button[title="Add to My Week"]\').length'), 0);
    assert.equal(await evaluate('document.querySelector(\'a[href="/signup"]\')?.textContent.includes("Create a free account")'), true);
    assert.equal(await evaluate('document.querySelector(\'.app-topbar\')?.textContent.includes("Detroit")'), false);
    assert.equal(await evaluate('fetch("/api/v1/budgets").then(response => response.status)'), 401);
    await evaluate(`(() => {
      const original = window.fetch.bind(window);
      window.eventSearches = [];
      window.placeImports = [];
      window.fetch = async (input, options) => {
        const url = new URL(input, location.origin);
        if (url.pathname === '/api/events') {
          window.eventSearches.push(url.searchParams.get('lat'));
          return Response.json({ events: window.placeImports.length ? [{ ...${JSON.stringify(fixture.savedListing)}, startDateTime: '2027-01-02T03:30:00.000Z' }] : [] });
        }
        if (url.pathname !== '/api/locations') return original(input, options);
        if (options?.method === 'POST') { window.placeImports.push(JSON.parse(options.body).id); return Response.json({ found: 1 }); }
        return Response.json({ places: [
          { id: 1, label: 'Springfield, Missouri', lat: 37.2, lng: -93.3, timeZone: 'America/Chicago' },
          { id: 2, label: 'Los Angeles, California', lat: 34.05, lng: -118.24, timeZone: 'America/Los_Angeles' },
        ] });
      };
      document.querySelector('[role="combobox"][aria-label="Location"]').focus();
    })()`);
    await send('Input.insertText', { text: 'los' });
    await until(() => evaluate('document.querySelectorAll(\'#location-options [role="option"]\').length === 2'), 'matching cities');
    await press('ArrowDown', 'ArrowDown', 40);
    await press('Enter', 'Enter', 13);
    await until(() => evaluate('document.querySelector("main").textContent.includes("7:30 PM PST")'), 'events at the chosen city in its own time');
    assert.deepEqual(await evaluate('window.placeImports'), [2]);
    assert.equal(await evaluate('window.eventSearches.at(-1)'), '34.05');
    assert.equal(await evaluate('document.querySelector(\'[aria-label="Location"]\').value'), 'Los Angeles, California');
    await evaluate('document.querySelector(\'button[aria-label="Clear location"]\').click()');
    await until(() => evaluate('window.eventSearches.at(-1) === "42.3314"'), 'clearing the city returns to the default region');
    await evaluate('[...document.querySelectorAll("main button")].find(button => button.textContent === "Food & places").click()');
    await until(() => evaluate('document.querySelector("main h1").textContent === "Food & Places" && document.querySelector("main").textContent.includes("Sign in to look up food")'),
      'guest is asked to sign in for places');
    await send('Page.navigate', { url: origin + '/events/' + encodeURIComponent(fixture.savedListing.id) });
    await until(() => evaluate(`document.querySelector('main h1')?.textContent === ${JSON.stringify(fixture.savedListing.title)}`),
      'guest opens an event page');
    await wait(1500); // the route guard used to send guests to /login shortly after the page appeared
    assert.match(await evaluate('location.pathname'), /^\/events\//);
    await send('Page.navigate', { url: origin + '/planner' });
    await until(() => evaluate('location.pathname === "/login"'), 'guest is kept out of private pages');
    await send('Page.navigate', { url: origin + '/login' });
    await until(() => evaluate('location.pathname === "/login" && document.readyState === "complete"'));

    // A click on a disabled button is silently ignored, so wait for the page to finish its last action.
    async function clickWhenEnabled(button) {
      await until(() => evaluate(`(() => {
        const button = ${button};
        if (!button || button.disabled) return false;
        button.click();
        return true;
      })()`), 'enabled button ' + button);
    }

    async function clickButton(text, scope = 'document') {
      await until(() => evaluate(`(() => {
        const button = [...((${scope})?.querySelectorAll('button') ?? [])].find(node =>
          !node.disabled && node.textContent.trim().startsWith(${JSON.stringify(text)}));
        if (!button) return false;
        button.click();
        return true;
      })()`), 'button ' + text);
    }

    await send('Page.navigate', { url: origin + '/signup' });
    await until(() => evaluate('document.querySelector("#signup-password")?.labels.length === 1'), 'signup form available');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('form input')].map(input => input.labels[0]?.textContent)`),
      ['Full name', 'Email', 'Password', 'Confirm password']);
    await evaluate('document.querySelector("#signup-password").focus()');
    await press('Tab', 'Tab', 9);
    assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Show password');
    await press('Enter', 'Enter', 13);
    await until(() => evaluate('document.querySelector("#signup-password").type === "text"'), 'keyboard shows signup password');
    await press('Tab', 'Tab', 9);
    assert.equal(await evaluate('document.activeElement.id'), 'signup-confirmPassword');
    await press('Tab', 'Tab', 9);
    assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Show password confirmation');
    await clickButton('Create account');
    await until(() => evaluate(`(() => {
      const email = document.querySelector('#signup-email');
      return email.getAttribute('aria-invalid') === 'true' &&
        Boolean(document.getElementById(email.getAttribute('aria-describedby'))?.textContent.trim());
    })()`), 'signup validation associates the email error');
    await evaluate(`(() => {
      window.signupPasswordGrants = 0;
      const original = window.fetch.bind(window);
      window.fetch = (url, options) => {
        if (String(url).includes('grant_type=password')) window.signupPasswordGrants++;
        return original(url, options);
      };
    })()`);
    for (const [id, value] of [
      ['signup-name', 'Signup Fixture'], ['signup-email', 'signup-limited@example.test'],
      ['signup-password', 'FixturePass123!'], ['signup-confirmPassword', 'FixturePass123!'],
    ]) {
      await evaluate(`document.getElementById(${JSON.stringify(id)}).focus()`);
      await send('Input.insertText', { text: value });
    }
    await clickButton('Create account');
    await until(() => evaluate('document.querySelector(\'[role="alert"]\')?.textContent.includes("Too many sign-up attempts.")'),
      'signup rate limit stays on the form');
    assert.equal(await evaluate('location.pathname'), '/signup');
    assert.equal(await evaluate('window.signupPasswordGrants'), 0);
    await evaluate('document.querySelector("#signup-email").focus(); document.querySelector("#signup-email").select()');
    await send('Input.insertText', { text: 'signup-pending@example.test' });
    await clickButton('Create account');
    await until(() => evaluate('document.body.textContent.includes("Check your inbox") && document.body.textContent.includes("signup-pending@example.test")'), 'signup reports pending confirmation');
    assert.equal(await evaluate('fetch("/api/v1/budgets").then(response => response.status)'), 401);

    await send('Page.navigate', { url: origin + '/reset-password' });
    await until(() => evaluate('document.body.textContent.includes("This reset link is unavailable.")'), 'reset route requires a code');
    await send('Page.navigate', { url: origin + '/login' });
    await clickButton('Forgot password?');
    await until(() => evaluate('Boolean(document.querySelector("#reset-email"))'), 'recovery request form available');
    await evaluate('document.querySelector("#reset-email").focus()');
    await send('Input.insertText', { text: fixture.recoveryEmail });
    await clickButton('Send reset link');
    await until(() => evaluate('document.body.textContent.includes("Check your inbox")'), 'recovery request acknowledged');
    await send('Page.navigate', { url: origin + '/reset-password?code=fixture-recovery-code' });
    await until(() => evaluate('Boolean(document.querySelector("input[name=confirmation]"))'), 'recovery code exchanged');
    assert.equal(await evaluate('location.search'), '');
    assert.equal(await evaluate('fetch("/api/v1/budgets").then(response => response.status)'), 401);
    for (const name of ['password', 'confirmation']) {
      await evaluate(`document.querySelector('input[name="${name}"]').focus()`);
      await send('Input.insertText', { text: 'SyntheticRecovery123!' });
    }
    await clickButton('Update password');
    await until(() => evaluate('document.body.textContent.includes("Password updated.")'), 'recovery password updated');
    await fixture.verifyRecoveryPassword();
    assert.equal(await evaluate('fetch("/api/v1/budgets").then(response => response.status)'), 401);

    const onboarded = new Set();
    let navigation = 0;
    async function setFixtureSession(cookie) {
      for (const part of cookie.split('; ')) {
        const separator = part.indexOf('=');
        const result = await send('Network.setCookie', { url: origin, name: part.slice(0, separator),
          value: decodeURIComponent(part.slice(separator + 1)), path: '/' });
        assert.equal(result.success, true);
      }
    }
    async function openPlannerAs(index) {
      await setFixtureSession(fixture.cookies[index]);
      if (!onboarded.has(index)) {
        await send('Page.navigate', { url: origin + '/onboarding' });
        await until(() => evaluate('location.pathname === "/onboarding" && document.body.textContent.includes("Step 1 of 4")'),
          'onboarding for account ' + index);
        const outdoor = '[...document.querySelectorAll("button[aria-pressed]")].find(button => button.textContent.includes("Outdoor"))';
        await until(() => evaluate(`${outdoor}?.getAttribute("aria-pressed") === "false"`), 'unselected onboarding vibe');
        await evaluate(`${outdoor}.focus()`);
        await press('Enter', 'Enter', 13);
        await until(() => evaluate(`${outdoor}?.getAttribute("aria-pressed") === "true"`), 'keyboard selects onboarding vibe');
        for (const step of [2, 3, 4]) {
          await clickButton('Continue');
          await until(() => evaluate('document.body.textContent.includes("Step ' + step + ' of 4") && document.activeElement.tagName === "H1"'), 'onboarding step ' + step);
        }
        await evaluate(`(() => {
          const fetchOriginal = window.fetch;
          window.onboardingGeocoderRequests = 0;
          window.fetch = (...args) => {
            if (String(args[0]).includes('nominatim.openstreetmap.org')) window.onboardingGeocoderRequests++;
            return fetchOriginal.apply(window, args);
          };
        })()`);
        await clickButton("Let's go");
        await until(() => evaluate('location.pathname === "/"'), 'onboarding completion');
        assert.equal(await evaluate("window.onboardingGeocoderRequests"), 0);
        if (index === 0) {
          await evaluate(`(() => {
            const send = window.fetch.bind(window);
            window.nearbyRefreshes = [];
            window.nearbyFixtureFail = true;
            window.fetch = async (input, options) => {
              const url = new URL(input, location.origin);
              if (url.pathname === "/api/events" && url.searchParams.get("limit") === "6") {
                window.nearbyRefreshes.push(url.searchParams.get("lat") + "," + url.searchParams.get("lng"));
                return window.nearbyFixtureFail
                  ? new Response(null, { status: 503 }) : Response.json({ events: window.nearbyFixtureEvents ?? [] });
              }
              return send(input, options);
            };
          })()`);
          await until(() => evaluate(`(() => {
            const button = document.querySelector('button[aria-label="Refresh nearby events"]');
            if (!button) return false;
            button.click();
            return true;
          })()`), 'refresh catalog events control');
          await until(() => evaluate('window.nearbyRefreshes.length > 0'), 'dashboard requests catalog events after refresh');
          await until(() => evaluate('document.body.textContent.includes("Nearby events couldn’t be loaded.")'), 'dashboard discovery unavailable');
          const refreshesBeforeRetry = await evaluate('window.nearbyFixtureFail = false; window.nearbyRefreshes.length');
          await clickButton('Try again');
          await until(() => evaluate('document.body.textContent.includes("No nearby events found")'), 'dashboard discovery empty after retry');
          assert.equal(await evaluate('window.nearbyRefreshes.length'), refreshesBeforeRetry + 1);
          assert.equal(await evaluate('window.nearbyRefreshes.at(-1)'), '42.33143,-83.04575', 'the onboarding city drives nearby events');
          const listing = fixture.savedListing;
          const saveControl = `[...document.querySelectorAll('button[aria-pressed]')]
            .find(button => button.getAttribute('aria-label') === ${JSON.stringify('Save ' + listing.title)})`;
          await evaluate(`window.nearbyFixtureEvents = [${JSON.stringify(listing)}];
            document.querySelector('button[aria-label="Refresh nearby events"]').click()`);
          await until(() => evaluate(`(${saveControl})?.getAttribute("aria-pressed") === "false"`), 'dashboard listing can be saved');
          const persisted = `JSON.parse(localStorage.getItem("escapade-v2-auth-storage"))
            .state.accounts[${JSON.stringify(fixture.users[0].id)}].savedEventIds.includes(${JSON.stringify(listing.id)})`;
          await evaluate(`(${saveControl}).click()`);
          await until(() => evaluate(`(${saveControl})?.getAttribute("aria-pressed") === "true" && ${persisted}`),
            'dashboard listing saved in the account catalog');
          await evaluate(`(${saveControl}).click()`);
          await until(() => evaluate(`(${saveControl})?.getAttribute("aria-pressed") === "false" && !(${persisted})`),
            'dashboard listing removed from the account catalog');
          const detailsPath = '/events/' + encodeURIComponent(listing.id);
          await evaluate(`document.querySelector('a[href=' + JSON.stringify(${JSON.stringify(detailsPath)}) + ']').focus()`);
          await press('Enter', 'Enter', 13);
          await until(() => evaluate(`location.pathname === ${JSON.stringify(detailsPath)} &&
            document.querySelector("h1")?.textContent.includes(${JSON.stringify(listing.title)})`), 'keyboard opens dashboard event details');

        }
        onboarded.add(index);
      }
      const query = '?fixture=' + ++navigation;
      await send('Page.navigate', { url: origin + '/planner' + query });
      await until(() => evaluate(`location.search === ${JSON.stringify(query)} &&
        Boolean(document.querySelector("#synced-schedule form"))`), "planner for fixture account " + index);
    }
    await openPlannerAs(0);
    // Sign-in sequences: onboarding is asked once per account, not once per browser.
    const forgetBrowser = `localStorage.removeItem("escapade-v2-auth-storage")`;
    const savedDetails = `(() => {
      const account = JSON.parse(localStorage.getItem("escapade-v2-auth-storage"))?.state.accounts[${JSON.stringify(fixture.users[0].id)}];
      return ["/", "/budget"].includes(location.pathname) && document.body?.textContent.includes("Weekly Budget") && account?.userProfile.onboardingCompleted === true &&
        account.userProfile.vibes.includes("Outdoor") && account.userProfile.location === "Detroit, Michigan" && account.weeklySavingsGoal === 100;
    })()`;
    async function signIn() {
      for (const [field, text] of [['#login-email', fixture.users[0].email], ['#login-password', 'fixture-password']]) {
        await until(() => evaluate(`Boolean(document.querySelector("${field}"))`), 'login field ' + field);
        await evaluate(`document.querySelector("${field}").focus()`);
        await send('Input.insertText', { text });
      }
      await clickButton('Sign in');
    }
    async function signOut() {
      await send('Page.navigate', { url: origin + '/budget' });
      await until(() => evaluate('location.pathname === "/budget" && Boolean(document.querySelector(\'button[aria-label="Account menu"]\'))'), 'budget page open');
      await evaluate('document.querySelector(\'button[aria-label="Account menu"]\').click()');
      await clickButton('Settings & Profile');
      await clickButton('Sign out');
      await until(() => evaluate('location.pathname === "/login"'), 'signing out of a protected page returns to login');
    }
    await evaluate(forgetBrowser);
    await send('Page.navigate', { url: origin + '/login' });
    await until(() => evaluate(savedDetails), 'a signed-in person in a new browser skips onboarding');
    await setFixtureSession(fixture.cookies[0]);
    await evaluate(forgetBrowser);
    await send('Page.navigate', { url: origin + '/budget' });
    await until(() => evaluate(savedDetails), 'an older session without saved details skips onboarding');
    await signOut();
    await signIn();
    await until(() => evaluate(savedDetails), 'signing in again in the same browser skips onboarding');
    await signOut();
    await evaluate(forgetBrowser);
    await signIn();
    await until(() => evaluate(savedDetails), 'signing in with a new browser skips onboarding');
    await openPlannerAs(0);
    assert.equal(weatherNetworkRequests, 0);
    await evaluate(installWeatherFixture);
    await clickButton('Load local forecast');
    await until(() => evaluate('document.body.textContent.includes("7-Day Forecast · Detroit, Michigan")'), 'synthetic weather forecast rendered');
    const [weatherRequest] = await evaluate('window.plannerWeatherRequests');
    assert.match(weatherRequest.latitude, /^-?\d+\.\d$/);
    assert.match(weatherRequest.longitude, /^-?\d+\.\d$/);
    assert.equal(weatherRequest.credentials, 'omit');
    assert.equal(weatherRequest.referrerPolicy, 'no-referrer');
    assert.equal(weatherRequest.cache, 'no-store');
    assert.equal(weatherRequest.redirect, 'error');
    const forecastSection = 'document.querySelector(\'section[aria-label="Seven-day forecast"]\')';
    assert.equal(await evaluate(`${forecastSection}.textContent.includes("50°F")`), true);
    assert.deepEqual(await evaluate(`[...${forecastSection}.querySelectorAll("time")].map(day => day.dateTime)`), ['2026-11-26']);
    assert.equal(await evaluate(`${forecastSection}.querySelector("time").textContent.trim() ===
      new Intl.DateTimeFormat(navigator.languages, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
        .format(new Date("2026-11-26T00:00:00Z"))`), true);
    assert.equal(await evaluate(`${forecastSection}.querySelector('[role="img"]').ariaLabel`), 'Rain');
    await evaluate(`(() => {
      const unit = ${forecastSection}.querySelector("select");
      unit.value = "celsius";
      unit.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await until(() => evaluate(`${forecastSection}.textContent.includes("10°C")`), 'Celsius forecast rendered');
    assert.equal(await evaluate('window.plannerWeatherRequests.length'), 1);
    await clickButton('Hide forecast');
    await until(() => evaluate('!document.body.textContent.includes("7-Day Forecast")'), 'forecast dismissed');
    assert.equal(await evaluate('window.plannerWeatherRequests.length'), 1);
    await openPlannerAs(0);
    assert.equal(weatherNetworkRequests, 0);
    assert.equal(await evaluate('Boolean(' + forecastSection + ')'), false);
    await evaluate(installWeatherFixture);
    await clickButton('Load local forecast');
    await until(() => evaluate(`${forecastSection}?.textContent.includes("10°C")`), 'stored Celsius forecast rendered');
    assert.equal(await evaluate('window.plannerWeatherRequests.length'), 1);
    await clickButton('Hide forecast');
    await until(() => evaluate('!document.body.textContent.includes("7-Day Forecast")'), 'stored-unit forecast dismissed');
    const title = 'Browser offline fixture activity';
    async function authorizeBrowser() {
      const panel = '[...document.querySelectorAll("details")].find(node => node.querySelector("summary")?.textContent === "Planner sync devices")';
      await until(() => evaluate(`Boolean(${panel})`), 'sync device controls');
      await evaluate(`(${panel}).open = true`);
      await clickButton('Authorize this browser');
      await until(() => evaluate(`(${panel}).textContent.includes("This browser can sync queued changes.")`), 'browser enrolled');
      return evaluate(`fetch("/api/v1/planner/devices", {
        headers: { "X-Escapade-Subject": ${JSON.stringify(fixture.users[0].id)} },
      }).then(response => response.json()).then(data => data.currentDeviceId)`);
    }
    const firstDevice = await authorizeBrowser();
    assert.ok(firstDevice);
    const deviceCookies = await send('Network.getCookies', { urls: [origin + '/api/v1/planner/devices'] });
    const deviceCookie = deviceCookies.cookies.find(cookie => cookie.name.startsWith('escapade-sync-'));
    assert.ok(deviceCookie?.httpOnly && deviceCookie.secure && deviceCookie.sameSite === 'Strict');
    const midweek = new Date();
    midweek.setDate(midweek.getDate() - ((midweek.getDay() + 6) % 7) + 2);
    const day = midweek.toLocaleDateString('en-CA');
    const field = label => `[...document.querySelectorAll("#synced-schedule form label")]
      .find(node => node.firstChild.textContent === ${JSON.stringify(label)}).querySelector("input")`;
    await evaluate(field('Title') + '.focus()');
    await send('Input.insertText', { text: title });
    for (const [label, value] of [['Date', day], ['Start time', '12:00']]) {
      await evaluate(`(() => {
        const input = ${field(label)};
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
    }
    const submit = await evaluate(`(() => {
      const form = document.querySelector("#synced-schedule form");
      const button = form.querySelector('button[type=submit]');
      form.addEventListener('submit', () => { form.dataset.fixtureSubmitted = 'true'; });
      button.scrollIntoView({ block: 'center' });
      const box = button.getBoundingClientRect();
      return { valid: form.checkValidity(), disabled: button.disabled, x: box.x + box.width / 2, y: box.y + box.height / 2 };
    })()`);
    assert.equal(submit.valid, true, 'Planner form validity');
    assert.equal(submit.disabled, false, 'Planner submit enabled');
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots'] });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: submit.x, y: submit.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: submit.x, y: submit.y, button: 'left', clickCount: 1 });
    try {
      await until(() => evaluate('document.querySelector("#synced-schedule")?.textContent.includes("Waiting to sync")'),
        'queued activity in planner');
    } catch (error) {
      const details = await evaluate(`(() => {
        const schedule = document.querySelector('#synced-schedule');
        return { path: location.pathname, title: document.title, submitted: schedule?.querySelector('form')?.dataset.fixtureSubmitted,
          alerts: [...(schedule?.querySelectorAll('[role=alert], [role=status]') ?? [])].map(node => node.textContent),
          fields: [...(schedule?.querySelectorAll('input') ?? [])].map(node => [node.type, node.value]) };
      })()`);
      throw new Error(error.message + ': ' + JSON.stringify(details));
    }

    const queue = () => evaluate(`new Promise((resolve, reject) => {
      const db = indexedDB.open('escapade-planner', 1);
      db.onerror = () => reject(db.error);
      db.onsuccess = () => {
        const handle = db.result;
        const request = handle.transaction('pending').objectStore('pending').getAll();
        request.onsuccess = () => { resolve(request.result); handle.close(); };
        request.onerror = () => { reject(request.error); handle.close(); };
      };
    })`);
    const queued = await until(async () => (await queue())?.find(row => row.title === title), 'queue entry');
    assert.equal(queued.subject, fixture.users[0].id);
    assert.ok(queued.operationId);
    await fixture.revokeDevice(firstDevice);

    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await openPlannerAs(1);
    assert.equal((await queue()).find(row => row.title === title).operationId, queued.operationId);
    assert.equal(await evaluate(`document.body.innerText.includes(${JSON.stringify(title)})`), false);
    assert.deepEqual(await fixture.verify(title, day), []);

    await openPlannerAs(0);
    await until(() => evaluate('document.querySelector("#synced-schedule").textContent.includes("Authorize this browser in Planner sync devices")'),
      'revoked browser cannot replay after reload');
    assert.deepEqual(await fixture.verify(title, day), []);
    assert.equal((await queue()).find(row => row.title === title).operationId, queued.operationId);
    await evaluate(`(() => {
      const send = window.fetch.bind(window);
      window.plannerRetryOperations = [];
      window.fetch = async (url, options) => {
        if (url === "/api/v1/planner/slots" && options?.method === "POST") {
          const operation = JSON.parse(options.body).operationId;
          window.plannerRetryOperations.push(operation);
          if (window.plannerRetryOperations.length === 1) return new Response(null, { status: 503 });
        }
        return send(url, options);
      };
    })()`);
    assert.notEqual(await authorizeBrowser(), firstDevice);
    await until(() => evaluate('document.querySelector("#synced-schedule").textContent.includes("Your changes are still queued")'),
      'transient sync failure explains retry');
    assert.deepEqual(await fixture.verify(title, day), []);
    assert.equal((await queue()).find(row => row.title === title).operationId, queued.operationId);
    await clickButton('Retry sync');

    const [saved] = await until(async () => {
      const rows = await fixture.verify(title, day);
      return rows.length ? rows : null;
    });
    assert.equal(saved.operationId, queued.operationId);
    assert.deepEqual(await evaluate('window.plannerRetryOperations'), [queued.operationId, queued.operationId]);
    await until(async () => !(await queue())?.some(row => row.title === title));
    await openPlannerAs(0);
    assert.equal((await fixture.verify(title, day)).length, 1);
    const schedule = 'document.querySelector("#synced-schedule")';
    const hasSavedSlot = `${schedule}?.querySelector("ul")?.textContent.includes(${JSON.stringify(title)})`;
    await until(() => evaluate(hasSavedSlot), 'synced slot rendered');
    await evaluate(`(() => {
      Object.defineProperty(navigator, "languages", { configurable: true, value: ["de-DE"] });
      window.dispatchEvent(new Event("languagechange"));
    })()`);
    await until(() => evaluate(`(() => {
      const row = [...${schedule}.querySelectorAll("li")].find(item => item.textContent.includes(${JSON.stringify(title)}));
      const start = row?.querySelector("time");
      return start?.dateTime === ${JSON.stringify(saved.startsAt)} &&
        start.textContent === new Date(start.dateTime).toLocaleString("de-DE", {
          timeZone: ${JSON.stringify(saved.timeZone)}, calendar: "gregory", dateStyle: "medium", timeStyle: "short",
        });
    })()`), 'open synced schedule updates to German formatting');
    await evaluate(`(() => {
      delete navigator.languages;
      window.dispatchEvent(new Event("languagechange"));
    })()`);

    for (const [label, value] of [['Date', day], ['Timezone (e.g. America/New_York)', 'Unknown/Timezone']]) {
      await evaluate(`(() => {
        const input = ${field(label)};
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
    }
    await until(() => evaluate(`${schedule}.textContent.includes("Enter a recognized timezone.")`), 'timezone error rendered');
    const renderedContrast = `(() => {
      const root = ${schedule};
      const luminance = color => {
        const channels = color.match(/[\\d.]+/g).slice(0, 3).map(channel => Number(channel) / 255);
        const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
        return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
      };
      const contrast = (element, surface) => {
        const a = luminance(getComputedStyle(element).color);
        const b = luminance(getComputedStyle(surface).backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const button = root.querySelector('form button[type="submit"]');
      const secondary = root.querySelector('button.btn-secondary');
      const error = [...root.querySelectorAll('form p')].find(text => text.textContent === 'Enter a recognized timezone.');
      return [contrast(root.querySelector('h2'), root), contrast(root.querySelector('li p:nth-child(2)'), root),
        contrast(button, button), contrast(error, root), contrast(secondary, secondary)];
    })()`;
    const initialTheme = await until(() => evaluate('document.documentElement.dataset.theme'), 'planner theme applied');
    const toggleTheme = async theme => {
      await evaluate(`document.querySelector('button[aria-label="Switch to ${theme} mode"]').click()`);
      await until(() => evaluate(`document.documentElement.dataset.theme === "${theme}"`), theme + ' theme applied');
    };
    const alternateTheme = initialTheme === 'dark' ? 'light' : 'dark';
    const verifyContrast = theme => until(async () => (await evaluate(renderedContrast)).every(ratio => ratio >= 4.5),
      theme + ' planner text, primary action and validation error meet 4.5:1 after theme transitions');
    await verifyContrast(initialTheme);
    await toggleTheme(alternateTheme);
    await verifyContrast(alternateTheme);
    await toggleTheme(initialTheme);
    await press('Tab', 'Tab', 9);
    await evaluate(`${schedule}.querySelector("button.btn-secondary").focus()`);
    assert.equal(await evaluate(`(() => {
      const button = ${schedule}.querySelector("button.btn-secondary");
      const style = getComputedStyle(button);
      return button.matches(":focus-visible") && style.outlineStyle === "solid" &&
        parseFloat(style.outlineWidth) >= 2 && button.getBoundingClientRect().height >= 32;
    })()`), true);
    await openPlannerAs(0);
    await until(() => evaluate(hasSavedSlot), 'synced schedule restored after contrast checks');
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots*'] });
    await evaluate('window.dispatchEvent(new Event("offline"))');
    await until(() => evaluate(`${schedule}.textContent.includes("It may be out of date.")`), 'offline freshness notice');
    assert.equal(await evaluate(hasSavedSlot), true);
    assert.equal(await evaluate(`${schedule}.textContent.includes("Cancel activity")`), false);
    await evaluate(`[...[...${schedule}.querySelectorAll("li")].find(row => row.textContent.includes(${JSON.stringify(title)}))
      .querySelectorAll("button")].find(button => button.textContent.trim() === "Edit activity").click()`);
    await until(() => evaluate(`Boolean(${schedule}.querySelector('form[aria-label="Edit synced activity"]'))`), 'offline slot editor');
    const editTitle = 'Synthetic offline title change';
    await evaluate(`(() => {
      const input = ${schedule}.querySelector('form[aria-label="Edit synced activity"] input');
      input.focus();
      input.select();
    })()`);
    await send('Input.insertText', { text: editTitle });
    await clickButton('Queue activity edit');
    const rejectedEdit = await until(async () => (await queue()).find(row => row.kind === 'edit'), 'queued edit');
    assert.equal(rejectedEdit.expectedRevision, saved.revision);
    assert.equal(rejectedEdit.title, editTitle);
    assert.equal((await fixture.reviseSlot(saved)).revision, saved.revision + 1);
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await evaluate('window.dispatchEvent(new Event("online"))');
    await until(() => evaluate(`${hasSavedSlot} && !${schedule}.textContent.includes("It may be out of date.")`), 'schedule refreshed');
    await until(() => evaluate(`${schedule}.textContent.includes("This slot changed on another device")`), 'stale edit shown');
    assert.equal((await fixture.verify(title, day))[0].revision, saved.revision + 1);
    await clickButton('Review current activity');
    await clickButton('Queue activity edit');
    await until(async () => (await fixture.verify(title, day))[0]?.revision === saved.revision + 2, 'reviewed edit synced');
    await until(async () => !(await queue()).some(row => row.kind === 'edit'), 'resolved edit removed from queue');
    await openPlannerAs(1);
    await until(() => evaluate(`!${schedule}.textContent.includes("Loading synced activities")`), 'second account schedule loaded');
    assert.equal(await evaluate(`Boolean(${hasSavedSlot})`), false);
    await openPlannerAs(0);
    await until(() => evaluate(hasSavedSlot), 'slot rendered for cancellation');
    const { targetId: competingTab } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId: competingSession } = await send('Target.attachToTarget', { targetId: competingTab, flatten: true });
    const inCompetingTab = expression => evaluate(expression, competingSession);
    await send('Network.enable', {}, competingSession);
    await send('Network.setBlockedURLs', { urls: ['https://*'] }, competingSession);
    await send('Page.navigate', { url: origin + '/planner' + await evaluate('location.search') }, competingSession);
    await until(() => inCompetingTab(hasSavedSlot), 'second tab loaded the same activity before queueing');
    await until(() => inCompetingTab(`(() => {
      if (document.querySelector('form[aria-label="Edit synced activity"]')) return true;
      const row = [...${schedule}.querySelectorAll("li")].find(item => item.querySelector("p")?.textContent === ${JSON.stringify(title)});
      const button = [...(row?.querySelectorAll("button") ?? [])].find(item => item.textContent.trim() === "Edit activity");
      if (!button || button.disabled) return false;
      button.click();
      return Boolean(document.querySelector('form[aria-label="Edit synced activity"]'));
    })()`), 'second tab staged an activity edit');
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots*'] }, competingSession);
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots*'] });
    await evaluate('window.dispatchEvent(new Event("offline"))');
    await until(() => evaluate(`${schedule}.textContent.includes("Queue cancellation")`), 'offline cancellation action');
    const pendingCancellationRow = `[...${schedule}.querySelectorAll("li")].find(row =>
      row.querySelector("p")?.textContent === ${JSON.stringify(title)})`;
    await clickButton('Queue cancellation', pendingCancellationRow);
    await until(() => evaluate(`${schedule}.textContent.includes("Confirm cancellation")`), 'cancellation confirmation');
    await clickButton('Confirm cancellation', pendingCancellationRow);
    const cancellation = await until(async () => (await queue()).find(row => row.kind === 'cancel'), 'queued cancellation');
    await until(() => evaluate(`Boolean(${pendingCancellationRow}) &&
      ![...(${pendingCancellationRow}).querySelectorAll("button")]
        .some(button => ["Edit activity", "Queue completion", "Queue cancellation"].includes(button.textContent.trim()))`),
      'a queued cancellation prevents competing controls for the same slot');
    try {
      await inCompetingTab(`document.querySelector('form[aria-label="Edit synced activity"] button[type="submit"]').click()`);
      await until(() => inCompetingTab(`${schedule}?.textContent.includes("An update is already pending for this activity in this browser.")`),
        'stale tab cannot enqueue an edit over the pending cancellation');
      assert.deepEqual((await queue()).filter(row => row.slotId === cancellation.slotId).map(row => row.kind), ['cancel']);
    } finally {
      await send('Target.closeTarget', { targetId: competingTab });
    }
    assert.equal(cancellation.subject, fixture.users[0].id);
    assert.equal(cancellation.version, 1);
    const beforeCancellation = (await fixture.verify(title, day))[0];
    assert.equal(cancellation.expectedRevision, beforeCancellation.revision);
    const revisedCancellation = await fixture.reviseSlot(beforeCancellation);
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await openPlannerAs(1);
    assert.ok((await queue()).some(row => row.operationId === cancellation.operationId));
    await openPlannerAs(0);
    await until(() => evaluate(`${schedule}.textContent.includes("Cancellation was rejected")`), 'stale cancellation held for review');
    assert.equal((await fixture.verify(title, day))[0].revision, revisedCancellation.revision);
    await clickButton('Discard rejected request');
    await until(async () => !(await queue()).some(row => row.operationId === cancellation.operationId), 'stale cancellation discarded');
    await openPlannerAs(0);
    await until(() => evaluate(hasSavedSlot), 'revised cancellation fixture rendered');
    await clickButton('Cancel activity', pendingCancellationRow);
    await clickButton('Confirm cancellation', pendingCancellationRow);
    await until(async () => !(await queue()).some(row => row.operationId === cancellation.operationId), 'cancellation synced');
    await until(async () => (await fixture.verify(title, day)).length === 0, 'server slot cancelled');
    await fixture.withTravelSlots(day, async travelTitle => {
      await openPlannerAs(0);
      const travelRow = `[...${schedule}.querySelectorAll("li")].find(item => item.textContent.includes(${JSON.stringify(travelTitle)}))`;
      await until(() => evaluate(`Boolean(${travelRow})`), 'scheduled travel origin rendered');
      await evaluate(`[...(${travelRow}).querySelectorAll("button")].find(button => button.textContent.trim() === "Edit activity").click()`);
      const editTime = `${schedule}.querySelector('form[aria-label="Edit synced activity"] input[type="time"]')`;
      async function enterTravelTime(time) {
        await until(() => evaluate(`Boolean(${editTime})`), 'travel activity editor ready');
        await evaluate(`(() => {
          const input = ${editTime};
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(time)});
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        await clickButton('Queue activity edit');
      }
      await enterTravelTime('02:35');
      await until(() => evaluate(`${schedule}.textContent.includes("This edit leaves too little estimated travel time between venues.")`),
        'travel conflict displayed');
      assert.equal((await fixture.verify(travelTitle, day))[0].revision, 0);
      await clickButton('Review current activity');
      await enterTravelTime('02:01');
      const revised = await until(async () => {
        const [slot] = await fixture.verify(travelTitle, day);
        return slot?.revision === 1 ? slot : null;
      }, 'travel edit replayed with sufficient gap');
      assert.equal(revised.startsAt, day + 'T02:01:00.000Z');
      await until(async () => !(await queue()).some(row => row.slotId === revised.id), 'travel edit queue cleared');
    });
    const endsAt = new Date(fixture.completionFixtureEnd);
    const completionSlot = await fixture.createSlot({
      operationId: crypto.randomUUID(), title: 'Browser offline completion fixture',
      startsAt: new Date(+endsAt - 60_000).toISOString(), endsAt: endsAt.toISOString(), timeZone: 'UTC',
    });
    const completionRow = `[...${schedule}.querySelectorAll("li")].find(item => item.textContent.includes(
      ${JSON.stringify(completionSlot.title)}))`;
    await openPlannerAs(0);
    await until(() => evaluate(`Boolean(${completionRow})`), 'completion fixture rendered');
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots*'] });
    await evaluate('window.dispatchEvent(new Event("offline"))');
    await clickButton('Queue completion', completionRow);
    const completion = await until(async () => (await queue()).find(row => row.kind === 'complete'), 'queued completion');
    assert.equal(completion.slotId, completionSlot.id);
    assert.equal(completion.subject, fixture.users[0].id);
    assert.equal(completion.expectedRevision, completionSlot.revision);
    assert.equal('reflection' in completion, false);
    await fixture.reviseSlot(completionSlot);
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await evaluate('window.dispatchEvent(new Event("online"))');
    await until(() => evaluate(`${schedule}.textContent.includes("Completion was rejected")`), 'stale completion held for review');
    assert.equal((await fixture.readCompletion(completionSlot.id)).completedAt, null);
    await clickButton('Discard rejected request');
    await until(async () => !(await queue()).some(row => row.operationId === completion.operationId), 'stale completion discarded');
    await openPlannerAs(0);
    await until(() => evaluate(`Boolean(${completionRow})`), 'revised completion fixture rendered');
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots*'] });
    await evaluate('window.dispatchEvent(new Event("offline"))');
    await clickButton('Queue completion', completionRow);
    await until(async () => (await queue()).some(row => row.operationId === completion.operationId &&
      row.expectedRevision === completionSlot.revision + 1), 'reconfirmed completion uses latest revision');
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await evaluate('window.dispatchEvent(new Event("online"))');
    await until(() => evaluate(`(${completionRow})?.textContent.includes("Completed · Edit reflection")`), 'completion replay rendered');
    console.log('Verified Chromium stale cancellation and completion recovery after edits on another device.');
    async function press(key, code, windowsVirtualKeyCode) {
      const params = { key, code, windowsVirtualKeyCode };
      await send('Input.dispatchKeyEvent', key === 'Enter'
        ? { type: 'keyDown', text: '\r', unmodifiedText: '\r', ...params }
        : { type: 'rawKeyDown', ...params });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, mobile: false, deviceScaleFactor: 1 });
    const mobileToggle = 'document.querySelector(\'button[aria-controls="main-navigation-sidebar"]\')';
    const mainNavigation = 'document.querySelector(\'#main-navigation-sidebar nav\')';
    async function accessibleNode(role, name) {
      const { nodes } = await send('Accessibility.getFullAXTree');
      return nodes.find(node => !node.ignored && node.role?.value === role && node.name?.value === name);
    }
    await until(() => evaluate(`${mobileToggle}.checkVisibility() && !${mainNavigation}.checkVisibility()`),
      'closed mobile navigation is hidden');
    assert.equal(await accessibleNode('navigation', 'Main'), undefined);
    assert.ok(await accessibleNode('button', 'Main navigation'));
    await evaluate(`${mobileToggle}.focus()`);
    await press('Enter', 'Enter', 13);
    await until(() => evaluate(`${mobileToggle}.getAttribute('aria-expanded') === 'true' &&
      ${mainNavigation}.checkVisibility()`), 'keyboard opens mobile navigation');
    assert.ok(await accessibleNode('navigation', 'Main'));
    assert.equal((await accessibleNode('button', 'Main navigation')).properties.find(property =>
      property.name === 'expanded')?.value.value, true);
    const currentNavigationLink = `${mainNavigation}.querySelector('[aria-current="page"]')`;
    assert.equal(await evaluate(`${currentNavigationLink}.getAttribute('href')`), '/planner');
    assert.equal(await evaluate(`document.activeElement === ${currentNavigationLink}`), true);
    await press('Escape', 'Escape', 27);
    await until(() => evaluate(`document.activeElement === ${mobileToggle} &&
      ${mobileToggle}.getAttribute('aria-expanded') === 'false' && !${mainNavigation}.checkVisibility()`),
      'Escape closes mobile navigation and restores focus');
    assert.equal(await accessibleNode('navigation', 'Main'), undefined);
    await send('Emulation.clearDeviceMetricsOverride');
    console.log('Verified Chromium mobile navigation visibility, current page and keyboard dismissal.');

    const week = 'document.querySelector("#planner-week").textContent';
    const currentWeek = await evaluate(week);
    await evaluate('document.querySelector(\'button[aria-label="Previous week"]\').focus()');
    assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Previous week');
    await press('Enter', 'Enter', 13);
    await until(() => evaluate(`${week} !== ${JSON.stringify(currentWeek)}`), 'previous week selected by keyboard');
    await press('Tab', 'Tab', 9);
    assert.equal(await evaluate('document.activeElement.textContent.trim()'), 'Today');
    await press('Tab', 'Tab', 9);
    assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Next week');
    await press('Enter', 'Enter', 13);
    await until(() => evaluate(`${week} === ${JSON.stringify(currentWeek)} && Boolean(${completionRow})`), 'returned to saved week');

    await evaluate(`[...(${completionRow}).querySelectorAll("button")].find(button => button.textContent.includes("Edit reflection")).focus()`);
    await press('Enter', 'Enter', 13);
    const textarea = `${schedule}.querySelector("textarea")`;
    await until(() => evaluate(`Boolean(${textarea})`), 'reflection editor ready');
    await evaluate(`${textarea}.focus()`);
    const draft = 'Synthetic reflection kept during connection loss';
    await send('Input.insertText', { text: draft });
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots*'] });
    await evaluate('window.dispatchEvent(new Event("offline"))');
    await until(() => evaluate(`${schedule}.textContent.includes("You can queue a save")`), 'offline draft status');
    assert.equal(await evaluate(`${textarea}.value`), draft);
    await clickButton('Queue reflection save');
    await until(() => evaluate(`${schedule}.textContent.includes("Reflection queued until you reconnect.")`), 'reflection queued in memory');
    assert.equal((await queue()).some(entry => JSON.stringify(entry).includes(draft)), false);
    await clickButton('Cancel queued save');
    assert.equal(await evaluate(`${textarea}.value`), draft);
    await clickButton('Queue reflection save');
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await evaluate('window.dispatchEvent(new Event("online"))');
    await until(async () => (await fixture.readCompletion(completionSlot.id)).reflection === draft, 'draft persisted after reconnection');
    await until(() => evaluate(`!${textarea}`), 'reflection editor closes after replay');
    await evaluate(`[...(${completionRow}).querySelectorAll("button")].find(button => button.textContent.includes("Edit reflection")).click()`);
    await until(() => evaluate(`${textarea}?.value === ${JSON.stringify(draft)}`), 'saved reflection reloaded');
    await evaluate(`${textarea}.focus(); ${textarea}.select()`);
    const queuedEdit = 'Synthetic unsynced reflection edit';
    const newerReflection = 'Synthetic reflection from another session';
    await send('Input.insertText', { text: queuedEdit });
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots*'] });
    await evaluate('window.dispatchEvent(new Event("offline"))');
    await clickButton('Queue reflection save');
    await fixture.saveReflection(completionSlot.id, newerReflection, draft);
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await evaluate('window.dispatchEvent(new Event("online"))');
    await until(() => evaluate(`${schedule}.textContent.includes("The schedule or reflection changed.")`), 'offline reflection conflict shown');
    assert.equal((await fixture.readCompletion(completionSlot.id)).reflection, newerReflection);
    assert.equal(await evaluate(`${textarea}.value`), queuedEdit);
    assert.equal((await queue()).some(entry => JSON.stringify(entry).includes(queuedEdit)), false);
    await evaluate(`[...${textarea}.form.querySelectorAll("button")].find(button => button.textContent === "Close").click()`);
    await fixture.saveReflection(completionSlot.id, draft, newerReflection);
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
    await clickButton('Download week as calendar file');
    const downloaded = await until(() => readFile(join(profile, 'escapade-planner.ics'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    }), 'calendar download created');
    assert.match(downloaded, /SUMMARY:Browser offline completion fixture\r\n/);
    const reminderSelect = `document.querySelector('section[aria-label="Synced schedule"] select')`;
    await evaluate(`${reminderSelect}.value = "15"; ${reminderSelect}.dispatchEvent(new Event("change", { bubbles: true }))`);
    await clickButton('Download week as calendar file');
    const reminderFile = await until(() => readFile(join(profile, 'escapade-planner-reminders.ics'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    }), 'calendar with reminder downloaded');
    assert.match(reminderFile, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M/);
    await clickButton('Download busy times only');
    const busyFile = await until(() => readFile(join(profile, 'escapade-busy-times.ics'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    }), 'busy-only calendar download created');
    assert.match(busyFile, /SUMMARY:Busy\r\n/);
    assert.doesNotMatch(busyFile, /Browser offline completion fixture|Synthetic reflection/);
    await clickButton('Download private reflections for this week');
    const reflectionFile = await until(() => readFile(join(profile, 'escapade-reflections.json'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    }), 'private reflection download created');
    assert.ok(JSON.parse(reflectionFile).reflections.some(row => row.reflection === draft));
    await clickButton('Download all synced personal data');
    const accountFile = await until(() => readFile(join(profile, 'escapade-account.json'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    }), 'account archive downloaded');
    const archive = JSON.parse(accountFile);
    assert.equal(archive.profile.email, fixture.users[0].email);
    assert.equal(archive.slots.find(row => row.id === completionSlot.id).reflection, draft);
    // The next download reuses this name; remove it so the wait cannot read the earlier file.
    await rm(join(profile, 'escapade-account.json'));
    await fixture.withLargeArchive(async () => {
      await clickButton('Download all synced personal data');
      const completeFile = await until(() => readFile(join(profile, 'escapade-account.json'), 'utf8').catch(error => {
        if (error.code === 'ENOENT') return null;
        throw error;
      }), 'complete account archive downloaded');
      const completeArchive = JSON.parse(completeFile);
      assert.equal(completeArchive.legacy.budgetHistory.length, 1001);
      assert.equal(completeArchive.groups.messages.length, 1001);
      assert.equal(completeArchive.pagination, undefined);
      console.log('Verified one-snapshot account archive download above 1,000 personal and shared records.');
    });
    assert.equal(downloaded.includes(draft), false);
    const importItem = 'Synthetic calendar import';
    const skippedItem = 'Unselected calendar event';
    const overlappingItem = 'Overlapping calendar event';
    const importDay = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const basicDay = importDay.replace(/-/g, '');
    const allDayTitle = 'Synthetic all-day calendar event';
    const allDayDate = new Date(Date.now() + 8 * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '');
    const floatingTitle = 'Synthetic calendar event without a time zone';
    const floatingDay = new Date(Date.now() + 10 * 86_400_000);
    floatingDay.setUTCMonth(floatingDay.getUTCMonth() + 1, 1);
    function firstWeekdayOfMonth(day) {
      while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() + 1);
      return day.toISOString().slice(0, 10);
    }
    const floatingDate = firstWeekdayOfMonth(floatingDay).replace(/-/g, '');
    const nextMonth = new Date(floatingDay);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 1);
    const expectedRepeat = firstWeekdayOfMonth(nextMonth);
    const exportEvent = (title, hour, uid = hour, duration = 'PT30M') => ['BEGIN:VEVENT', 'UID:' + uid + '@example.test', 'SUMMARY:' + title,
      'DTSTART:' + basicDay + 'T' + hour + '0000Z', 'DURATION:' + duration, 'END:VEVENT'];
    const overrideTitle = 'Synthetic moved calendar occurrence';
    const filteredTitle = 'Synthetic calendar month and position filters';
    const importWeekday = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][new Date(importDay).getUTCDay()];
    const selectedPeriodStart = importDay + 'T18:00:00.000Z';
    const selectedPeriodEnd = importDay + 'T18:25:15.000Z';
    const calendarInput = ['BEGIN:VCALENDAR', 'VERSION:2.0', ...exportEvent(importItem, '17').slice(0, -1),
      'RDATE;VALUE=PERIOD:' + basicDay + 'T180000Z/PT25M15S', 'END:VEVENT',
      ...exportEvent(skippedItem, '19'), ...exportEvent(overlappingItem, '18', 'overlap', 'PT30M30S'),
      'BEGIN:VEVENT', 'UID:all-day@example.test', 'SUMMARY:' + allDayTitle, 'DTSTART;VALUE=DATE:' + allDayDate, 'DURATION:P2D', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:floating@example.test', 'SUMMARY:' + floatingTitle,
      'DTSTART:' + floatingDate + 'T130015', 'DTEND:' + floatingDate + 'T140000',
      'RRULE:FREQ=MONTHLY;COUNT=2;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=1', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:moved@example.test', 'SUMMARY:' + overrideTitle,
      'DTSTART:' + basicDay + 'T130000Z', 'DURATION:PT30M', 'RRULE:FREQ=DAILY;COUNT=2;BYDAY=' + importWeekday, 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:moved@example.test', 'RECURRENCE-ID;RANGE=THISANDFUTURE:' + basicDay + 'T130000Z',
      'DTSTART:' + basicDay + 'T150000Z', 'DURATION:PT30M', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:filtered@example.test', 'SUMMARY:' + filteredTitle,
      'DTSTART:20270129T090000Z', 'DURATION:PT30M',
      'RRULE:FREQ=WEEKLY;COUNT=2;BYMONTH=1;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', 'END:VEVENT',
      'END:VCALENDAR', ''].join('\r\n');
    const importControls = '[...document.querySelectorAll("details")].find(node => node.querySelector("summary")?.textContent === "Import calendar file")';
    await evaluate(`(() => {
      const panel = ${importControls};
      panel.querySelector("summary").click();
      const input = panel.querySelector("input[type=file]");
      const transfer = new DataTransfer();
      transfer.items.add(new File([${JSON.stringify(calendarInput)}], "fixture.ics", { type: "text/calendar" }));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    const selection = `[...(${importControls}).querySelectorAll("label")].find(label =>
      label.textContent.includes(${JSON.stringify(importItem)}) &&
      label.querySelector("time")?.dateTime === ${JSON.stringify(selectedPeriodStart)})?.querySelector("input")`;
    await until(() => evaluate(`Boolean(${selection})`), 'calendar preview available');
    await evaluate(`(() => {
      Object.defineProperty(navigator, "languages", { configurable: true, value: ["de-DE"] });
      window.dispatchEvent(new Event("languagechange"));
    })()`);
    await until(() => evaluate(`(() => {
      const start = (${selection}).closest("label").querySelector("time");
      const expected = new Date(start.dateTime).toLocaleString("de-DE", {
        timeZone: "UTC", calendar: "gregory", year: "numeric", month: "short", day: "numeric",
        hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short",
      });
      return start.textContent === expected;
    })()`), 'open calendar preview updates to German formatting');
    await evaluate(`(() => {
      delete navigator.languages;
      window.dispatchEvent(new Event("languagechange"));
    })()`);

    assert.deepEqual(await evaluate(`[...(${selection}).closest("label").querySelectorAll("time[datetime]")]
      .map(time => time.dateTime)`), [selectedPeriodStart, selectedPeriodEnd]);
    const movedLabels = `[...(${importControls}).querySelectorAll("label")].filter(label => label.textContent.includes(${JSON.stringify(overrideTitle)}))`;
    assert.deepEqual(await evaluate(`(${movedLabels}).map(label => label.querySelector("time").dateTime)`), [
      importDay + 'T15:00:00.000Z',
      new Date(Date.parse(importDay + 'T15:00:00Z') + 7 * 86_400_000).toISOString(),
    ]);
    const filteredLabels = `[...(${importControls}).querySelectorAll("label")].filter(label =>
      label.textContent.includes(${JSON.stringify(filteredTitle)}))`;
    assert.deepEqual(await evaluate(`(${filteredLabels}).map(label => ({
      start: label.querySelector("time").dateTime, selected: label.querySelector("input").checked,
    }))`), [
      { start: '2027-01-29T09:00:00.000Z', selected: false },
      { start: '2028-01-07T09:00:00.000Z', selected: false },
    ]);
    assert.deepEqual(await fixture.verify(importItem, importDay), []);
    const allDayLabel = `[...(${importControls}).querySelectorAll("label")].find(label => label.textContent.includes(${JSON.stringify(allDayTitle)}))`;
    assert.equal(await evaluate(`${allDayLabel}?.textContent.includes("All day (" + new Intl.DateTimeFormat().resolvedOptions().timeZone + ")")`), true);
    const [allDayStart, allDayEnd] = await evaluate(`[...(${allDayLabel}).querySelectorAll("time")].map(time => time.dateTime)`);
    await evaluate(`(() => {
      const send = window.fetch.bind(window);
      window.calendarImportStatuses = [];
      window.fetch = async (url, options) => {
        const response = await send(url, options);
        if (url === "/api/v1/planner/slots" && options?.method === "POST" &&
          JSON.parse(options.body).title === ${JSON.stringify(importItem)}) {
          window.calendarImportStatuses.push(response.status);
        }
        return response;
      };
    })()`);
    for (let attempt = 0; attempt < 2; attempt++) {
      await evaluate(`(${selection}).click()`);
      await clickButton('Import selected events');
      await until(() => evaluate(`(${importControls}).textContent.includes("1 calendar event queued")`), 'calendar queued');
      await until(() => evaluate(`window.calendarImportStatuses.length === ${attempt + 1}`), 'calendar import response');
      await until(async () => (await fixture.verify(importItem, importDay)).length === 1 &&
        !(await queue()).some(row => row.title === importItem), 'calendar imported and queue cleared');
    }
    assert.deepEqual(await evaluate('window.calendarImportStatuses'), [201, 200]);
    const [importedPeriod] = await fixture.verify(importItem, importDay);
    assert.equal(importedPeriod.startsAt, selectedPeriodStart);
    assert.equal(importedPeriod.endsAt, selectedPeriodEnd);
    assert.deepEqual(await fixture.verify(skippedItem, importDay), []);
    await evaluate(`(${allDayLabel}).querySelector("input").click()`);
    await clickButton('Import selected events');
    const importedDay = await until(async () => (await fixture.verify(allDayTitle, allDayStart.slice(0, 10)))[0], 'all-day slot saved');
    assert.equal(importedDay.startsAt, allDayStart);
    assert.equal(importedDay.endsAt, allDayEnd);
    await until(async () => !(await queue()).some(row => row.title === allDayTitle), 'all-day event queue cleared');
    const floatingLabels = `[...(${importControls}).querySelectorAll("label")].filter(label => label.textContent.includes(${JSON.stringify(floatingTitle)}))`;
    assert.equal(await evaluate(`${floatingLabels}.length`), 2);
    const floatingLabel = `${floatingLabels}[0]`;
    assert.equal(await evaluate(`${floatingLabel}?.textContent.includes("Browser time zone (" + new Intl.DateTimeFormat().resolvedOptions().timeZone + ")")`), true);
    const [floatingStart, floatingEnd] = await evaluate(`[...(${floatingLabel}).querySelectorAll("time")].map(time => time.dateTime)`);
    await evaluate(`(${floatingLabel}).querySelector("input").click()`);
    await clickButton('Import selected events');
    const floatingSlot = await until(async () => (await fixture.verify(floatingTitle, floatingStart.slice(0, 10)))[0], 'floating slot saved');
    assert.equal(floatingSlot.startsAt, floatingStart);
    assert.equal(floatingSlot.endsAt, floatingEnd);
    await until(async () => !(await queue()).some(row => row.title === floatingTitle), 'floating event queue cleared');
    const repeatedStart = await evaluate(`${floatingLabels}[1].querySelector("time").dateTime`);
    const repeatedLocalDate = await evaluate(`new Intl.DateTimeFormat("sv-SE", {
      year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date(${JSON.stringify(repeatedStart)}))`);
    assert.equal(repeatedLocalDate, expectedRepeat);
    await evaluate(`${floatingLabels}[1].querySelector("input").click()`);
    await clickButton('Import selected events');
    const repeatedSlot = await until(async () => (await fixture.verify(floatingTitle, repeatedStart.slice(0, 10)))[0], 'monthly repeat saved separately');
    assert.equal(repeatedSlot.startsAt, repeatedStart);
    assert.notEqual(repeatedSlot.operationId, floatingSlot.operationId);
    await until(async () => !(await queue()).some(row => row.title === floatingTitle), 'repeated event queue cleared');
    await evaluate(`[...(${importControls}).querySelectorAll("label")]
      .find(label => label.textContent.includes(${JSON.stringify(overlappingItem)})).querySelector("input").click()`);
    await clickButton('Import selected events');
    const rejectedImport = await until(async () => (await queue()).find(row =>
      row.title === overlappingItem && row.conflict === 'This time overlaps a synced activity.'), 'overlapping calendar event rejected');
    assert.deepEqual(await fixture.verify(overlappingItem, importDay), []);
    await clickButton('Revise');
    await until(() => evaluate(`${field('Start time')}.value === "18:00"`), 'calendar conflict prefilled');
    await evaluate(`(() => {
      const input = ${field('Start time')};
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '19:30');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await clickButton('Queue revised activity');
    const revisedImport = await until(async () => (await fixture.verify(overlappingItem, importDay))[0], 'revised calendar event saved');
    assert.equal(revisedImport.startsAt, importDay + 'T19:30:00.000Z');
    assert.equal(revisedImport.endsAt, importDay + 'T20:00:30.000Z');
    await until(async () => !(await queue()).some(row => row.operationId === rejectedImport.operationId ||
      row.title === overlappingItem), 'rejected and replacement queue entries cleared');
    assert.equal((await fixture.verify(importItem, importDay)).length, 1);
    await send('Page.navigate', { url: origin + '/ai' });
    await until(() => evaluate('document.body.textContent.includes("Plans you approve are charged to your synced budget")'), 'itinerary budget loaded');
    const memory = '[...document.querySelectorAll("details")].find(node => node.querySelector("summary")?.textContent === "Planner memory")';
    await evaluate(`(${memory}).querySelector("summary").click()`);
    await clickButton('Turn on planner memory');
    const interestInput = `(${memory}).querySelector("input")`;
    await until(() => evaluate(`Boolean(${interestInput})`), 'planner memory enabled');
    await evaluate(`${interestInput}.focus()`);
    await send('Input.insertText', { text: 'Printmaking' });
    await clickButton('Remember interest');
    await until(() => evaluate(`(${memory}).textContent.includes("Printmaking · Expires")`), 'memory interest displayed');
    await clickButton('Turn off and delete interests');
    await clickButton('Keep planner memory on');
    await until(() => evaluate(`(${memory}).textContent.includes("Printmaking · Expires")`), 'cancel keeps remembered interest');
    await clickButton('Turn off and delete interests');
    await clickButton('Confirm turn off and delete');
    await until(() => evaluate(`(${memory}).textContent.includes("Turn on planner memory")`), 'planner memory revoked');
    assert.equal(await evaluate(`(${memory}).textContent.includes("Printmaking")`), false);
    await evaluate(`(${memory}).querySelector("summary").click()`);
    await evaluate(`(() => {
      const original = window.fetch.bind(window);
      window.fetch = async (input, options) => {
        if (new URL(input, location.origin).pathname !== '/api/v1/places') return original(input, options);
        window.fetch = original;
        window.placeQuery = JSON.parse(options.body).query;
        return Response.json({ places: [{ id: 'a', name: 'Synthetic Sushi', type: 'Sushi restaurant', address: '1 Main St', mapsUrl: 'https://maps.google.com/?cid=1',
          website: null, phone: '(313) 555-0100', rating: 4.5, ratingCount: 1200, price: '$20–$30', openNow: true, hours: ['Monday: Closed'], summary: '',
          features: ['Takes reservations'], miles: 0.4, sources: [] }] });
      };
      document.querySelector('input[aria-label="Planner message"]').focus();
    })()`);
    await send('Input.insertText', { text: 'Find sushi near me' });
    await press('Enter', 'Enter', 13);
    await until(() => evaluate('document.querySelector(\'main a[href="https://maps.google.com/?cid=1"]\')?.textContent === "Synthetic Sushi"'), 'planner lists places');
    assert.equal(await evaluate('window.placeQuery'), 'sushi');
    assert.equal(await evaluate('[...document.querySelectorAll("main [translate=no]")].some(node => node.textContent === "Google Maps")'), true, 'Google Maps is credited');
    await until(() => evaluate('!document.querySelector(\'input[aria-label="Planner message"]\').disabled'), 'planner ready again');
    await evaluate('document.querySelector(\'input[aria-label="Planner message"]\').focus()');
    await send('Input.insertText', { text: 'Plan an art itinerary' });
    await press('Enter', 'Enter', 13);
    const options = 'document.querySelectorAll("fieldset input[type=checkbox]")';
    await until(() => evaluate(`${options}.length === 2`), 'editable itinerary draft');
    assert.equal(await evaluate(`[...${options}].every(input => {
      const times = [...input.closest('label').querySelectorAll('time[datetime]')];
      return times.length === 2 && times.every(time => time.textContent.trim()) &&
        Date.parse(times[0].dateTime) < Date.parse(times[1].dateTime);
    })`), true);
    assert.equal(await evaluate('document.body.textContent.includes("commits their costs in your budget")'), true);
    await fixture.expireItineraryDrafts();
    await clickButton('Approve and save itinerary');
    await until(() => evaluate('document.body.textContent.includes("Generate a new draft.")'), 'expired draft rejected');
    assert.equal(await evaluate(`${options}.length`), 0);
    await evaluate('document.querySelector(\'input[aria-label="Planner message"]\').focus()');
    await send('Input.insertText', { text: 'Plan an art itinerary' });
    await press('Enter', 'Enter', 13);
    await until(() => evaluate(`${options}.length === 2`), 'replacement draft is independently editable');
    await evaluate(`[...${options}].find(input => input.parentElement.textContent.includes("itinerary omit")).click()`);
    await until(() => evaluate('document.body.textContent.includes("Selected total $7.25")'), 'edited itinerary total');
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/itineraries'] });
    await clickButton('Approve and save itinerary');
    await until(() => evaluate('document.body.textContent.includes("Retry to confirm the same save.")'), 'itinerary retry notice');
    assert.equal(await evaluate(`[...${options}].every(input => input.matches(":disabled"))`), true);
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await clickButton('Approve and save itinerary');
    await until(() => evaluate('document.body.textContent.includes("Saved to your synced planner and budget.")'), 'edited itinerary saved');
    await fixture.verifyEditedItinerary();
    console.log('Verified Chromium edited itinerary approval and exact selected commitment.');

    await send('Page.navigate', { url: origin + '/budget' });
    const budgetMetric = label => `[...document.querySelectorAll('[aria-labelledby="synced-budget-heading"] dt')]
      .find(node => node.textContent === ${JSON.stringify(label)})?.nextElementSibling.textContent`;
    await until(() => evaluate(`${budgetMetric('Committed')} === "$14.50"`), 'owner committed balance');
    await clickButton('Record expense');
    const expenseDate = 'document.querySelector(\'section[aria-label="Budget commitments"] input[name="date"]\')';
    const utcDate = new Date().toISOString().slice(0, 10);
    await until(() => evaluate(`Boolean(${expenseDate})`), 'expense date field');
    await evaluate(`(() => {
      const input = ${expenseDate};
      input.value = ${JSON.stringify(utcDate)};
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await clickButton('Save expense');
    await until(() => evaluate(`${budgetMetric('Spent')} === "$19.24" &&
      ${budgetMetric('Committed')} === "$7.25" && ${budgetMetric('Remaining')} === "$73.51"`), 'settled budget balance');
    const projectedSpending = `[...document.querySelectorAll('[aria-labelledby="synced-budget-heading"] p')]
      .find(node => node.textContent.startsWith("Projected spending at the current pace"))`;
    await until(() => evaluate(`Number((${projectedSpending})?.querySelector("strong")?.textContent.slice(1)) > 19.24`),
      'settled budget spending pace displayed');
    await send('Page.reload');
    await until(() => evaluate(`${budgetMetric('Spent')} === "$19.24"`), 'saved expense after reload');
    const startDate = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const endDate = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const budgetForm = 'document.querySelector(\'section[aria-labelledby="synced-budget-heading"] form:has(select[name="currency"])\')';
    await evaluate(`(() => {
      const form = ${budgetForm};
      form.elements.start.value = ${JSON.stringify(startDate)};
      form.elements.end.value = ${JSON.stringify(endDate)};
      form.elements.limit.value = "1250";
      form.elements.currency.value = "JPY";
      form.elements.currency.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await clickButton('Create budget');
    await until(() => evaluate(`${budgetMetric('Limit')} === "¥1,250"`), 'whole-unit JPY budget created');
    assert.equal(await evaluate(`Boolean(${projectedSpending})`), false);
    const selectPeriod = '[aria-labelledby="synced-budget-heading"] select:not([name="currency"])';
    const yenBudgetId = await evaluate(`document.querySelector(${JSON.stringify(selectPeriod)}).value`);
    await openPlannerAs(0);
    await until(() => evaluate(`Boolean(${completionRow})`), 'JPY commitment fixture rendered');
    await evaluate(`[...(${completionRow}).querySelectorAll("button")].find(button => button.textContent === "Link budget").click()`);
    const commitmentForm = 'document.querySelector(\'#synced-schedule form:has(select[name="period"])\')';
    await until(() => evaluate(`Boolean((${commitmentForm})?.elements.period.options[1])`), 'budget choices appear');
    await evaluate(`(() => {
      const select = (${commitmentForm}).elements.period;
      select.value = ${JSON.stringify(yenBudgetId)};
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await until(() => evaluate(`!(${commitmentForm}).elements.amount.disabled`), 'JPY commitment amount enabled');
    await evaluate(`(${commitmentForm}).elements.amount.value = "125"`);
    await clickButton('Save commitment');
    await until(() => evaluate(`(${completionRow})?.textContent.includes("¥125 · Committed")`), 'JPY commitment displayed');
    await send('Page.navigate', { url: origin + '/budget' });
    await until(() => evaluate(`Boolean([...(document.querySelector(${JSON.stringify(selectPeriod)})?.options ?? [])]
      .find(option => option.value === ${JSON.stringify(yenBudgetId)}))`), 'created JPY period loaded');
    await evaluate(`(() => {
      const select = document.querySelector(${JSON.stringify(selectPeriod)});
      select.value = ${JSON.stringify(yenBudgetId)};
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await until(() => evaluate(`${budgetMetric('Committed')} === "¥125"`), 'JPY budget shows commitment');
    await clickButton('Record expense');
    await until(() => evaluate(`Boolean(${expenseDate})`), 'JPY expense date field');
    await evaluate(`${expenseDate}.value = ${JSON.stringify(utcDate)}`);
    await evaluate(`${expenseDate}.form.elements.category.value = "Booking"`);
    await clickButton('Save expense');
    await until(() => evaluate(`${budgetMetric('Spent')} === "¥125" &&
      ${budgetMetric('Remaining')} === "¥1,125"`), 'JPY expense settled without conversion');
    await until(() => evaluate(`document.querySelector('[aria-label="Spending by category"]')?.textContent.includes("Booking¥125")`),
      'settlement category reflected in totals');
    const directForm = 'document.querySelector(\'form[aria-label="Direct expense"]\')';
    assert.equal(await evaluate(`${directForm}.textContent.includes("Amount (JPY)")`), true);
    await evaluate(`(() => {
      const form = ${directForm};
      form.elements.amount.value = "25";
      form.elements.date.value = ${JSON.stringify(utcDate)};
      form.elements.description.value = "Synthetic direct expense";
      form.elements.category.value = "Transport";
    })()`);
    await evaluate(`(() => {
      const send = window.fetch.bind(window);
      window.directExpenseAttempts = [];
      window.fetch = (input, options) => {
        if (String(input).endsWith("/expenses") && options?.method === "POST" &&
          JSON.parse(options.body).description === "Synthetic direct expense") {
          window.directExpenseAttempts.push({ path: String(input), body: options.body });
          if (window.directExpenseAttempts.length === 1) return Promise.reject(new TypeError("Synthetic interruption"));
        }
        return send(input, options);
      };
    })()`);
    assert.equal(await evaluate(`${directForm}.checkValidity()`), true);
    await evaluate(`${directForm}.requestSubmit()`);
    try {
      await until(() => evaluate(`${directForm}.textContent.includes("Connection interrupted")`), 'direct expense interrupted');
    } catch (error) {
      const state = await evaluate(`({
        alert: ${directForm}.querySelector("[role=alert]")?.textContent,
        message: ${directForm}.textContent,
        attempts: window.directExpenseAttempts.length,
      })`);
      throw new Error(error.message + ': ' + JSON.stringify(state));
    }
    await clickButton('Retry expense save');
    await until(() => evaluate(`${budgetMetric('Spent')} === "¥150" &&
      ${budgetMetric('Remaining')} === "¥1,100"`), 'direct expense added once to JPY budget');
    const attempts = await evaluate('window.directExpenseAttempts');
    assert.equal(attempts.length, 2);
    assert.deepEqual(attempts[0], attempts[1]);
    assert.equal(attempts[0].path, '/api/v1/budgets/' + yenBudgetId + '/expenses');
    const history = 'document.querySelector(\'section[aria-label="Expense history"]\')';
    await until(() => evaluate(`${history}?.textContent.includes("Synthetic direct expense") &&
      ${history}?.textContent.includes("Commitment settlement")`), 'JPY expense history refreshed');
    await until(() => evaluate(`document.querySelector('[aria-label="Spending by category"]')?.textContent.includes("Transport¥25")`),
      'JPY amount displayed under the saved expense category');
    await evaluate(`(() => {
      const original = window.fetch;
      window.fetch = async function(input, init) {
        const target = new URL(input, location.href);
        if (target.pathname.endsWith("/expenses") && target.searchParams.get("category") === "Transport") {
          if (target.searchParams.has("after")) {
            window.fetch = original;
            return Response.json({ code: "invalid_cursor" }, { status: 400 });
          }
          const response = await original.call(this, input, init);
          const data = await response.json();
          return Response.json({ ...data, nextCursor: "stale-category-cursor" });
        }
        return original.call(this, input, init);
      };
    })()`);
    await evaluate(`[...document.querySelectorAll('[aria-label="Spending by category"] a[href="#budget-expense-history"]')]
      .find(link => link.textContent === "View Transport expenses").click()`);
    await until(() => evaluate(`${history}?.textContent.includes("Category: Transport") &&
      ${history}.textContent.includes("Synthetic direct expense") && !${history}.textContent.includes("Commitment settlement")`),
      'category total opens only its matching expenses');
    await clickButton('Load more expenses');
    await until(() => evaluate(`${history}?.querySelector('[role="alert"]')?.textContent.includes("Expense history changed.")`),
      'stale category cursor offers a reload');
    await clickButton('Reload expense history');
    await until(() => evaluate(`${history}?.textContent.includes("Category: Transport") &&
      ${history}.textContent.includes("Synthetic direct expense") && !${history}.textContent.includes("Load more expenses")`),
      'reloading starts from the first page of the same category');

    const expenseCategoryFilter = 'document.querySelector(\'form[aria-label="Filter expenses"] input\')';
    await evaluate(`${expenseCategoryFilter}.focus(); ${expenseCategoryFilter}.select()`);
    await send('Input.insertText', { text: 'missing category' });
    await clickButton('Filter expenses');
    await until(() => evaluate(`${history}?.textContent.includes("No expenses match this category.")`),
      'expense history filters the selected budget by category');
    await clickButton('Show all expenses');
    await until(() => evaluate(`${history}?.textContent.includes("Commitment settlement")`),
      'clearing the category filter restores the expense history');
    await evaluate(`[...${history}.querySelectorAll("li")].find(row => row.textContent.includes("Synthetic direct expense"))
      .querySelector('button').click()`);
    await until(() => evaluate(`Boolean(${history}.querySelector('form[aria-label="Edit expense category"]'))`), 'expense category editor opened');
    await evaluate(`${history}.querySelector('form[aria-label="Edit expense category"] input').value = "Transit"`);
    await clickButton('Save category');
    await until(() => evaluate(`document.querySelector('[aria-label="Spending by category"]')?.textContent.includes("Transit¥25")`),
      'revised expense category reflected in totals');
    await evaluate(`[...document.querySelectorAll('summary')].find(node =>
      node.textContent === "Export selected budget").click()`);
    await clickButton('Download budget ledger');
    const ledger = JSON.parse(await until(() => readFile(join(profile, 'escapade-budget.json'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    }), 'private budget ledger downloaded'));
    assert.equal(ledger.period.currency, 'JPY');
    assert.equal(ledger.period.limitMinor, '1250');
    assert.deepEqual(ledger.expenses.map(row => row.amountMinor).sort(), ['125', '25']);
    const preview = `[...${history}.querySelectorAll("li")].find(row =>
      row.textContent.includes("Synthetic direct expense")).querySelector("details")`;
    await evaluate(`(${preview}).querySelector("summary").click()`);
    await evaluate(`(() => {
      const input = (${preview}).querySelector("input");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "3");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await until(() => evaluate(`(${preview}).textContent.includes("1 person pays ¥9") &&
      (${preview}).textContent.includes("2 people pay ¥8")`), 'JPY equal split preview');
    assert.equal(await evaluate(budgetMetric('Spent')), '¥150');

    const goal = 'document.querySelector(\'section[aria-label="One synced completion"]\')';
    await send('Page.navigate', { url: origin + '/goals' });
    await until(() => evaluate(`${goal}?.textContent.includes("1 / 1 check-ins")`), 'persisted synced goal progress');
    await evaluate(`document.querySelector('button[aria-label="Account menu"]').click()`);
    await clickButton('Settings & Profile');
    const profileDialog = 'document.querySelector("dialog[open]")';
    const accountMenu = 'document.querySelector(\'button[aria-label="Account menu"]\')';
    await until(() => evaluate(`${profileDialog}?.contains(document.activeElement) &&
      document.activeElement.getAttribute('aria-label') === 'Close settings'`), 'profile dialog receives initial focus');
    assert.ok(await accessibleNode('dialog', 'Settings'));
    assert.ok(await accessibleNode('button', 'Close settings'));
    assert.equal(await accessibleNode('button', 'Account menu'), undefined);
    await evaluate(`${accountMenu}.focus()`);
    assert.equal(await evaluate(`${profileDialog}.contains(document.activeElement)`), true);
    await press('Escape', 'Escape', 27);
    await until(() => evaluate(`!${profileDialog} && document.activeElement === ${accountMenu}`),
      'Escape dismisses settings and restores account menu focus');
    assert.equal(await accessibleNode('dialog', 'Settings'), undefined);
    assert.ok(await accessibleNode('button', 'Account menu'));
    await press('Enter', 'Enter', 13);
    await clickButton('Settings & Profile');
    await clickButton('Sign out');
    await until(() => evaluate('location.pathname === "/login"'), 'interactive sign-out');
    await send('Page.navigate', { url: origin + '/budget?fixture=signed-out' });
    await until(() => evaluate(`location.pathname === "/login" &&
      Boolean(document.querySelector('input[type="email"]'))`), 'protected budget directs signed-out browser to login');
    assert.equal(await evaluate(`document.body.textContent.includes("Synthetic direct expense")`), false);
    assert.equal(await evaluate('fetch("/api/v1/budgets").then(response => response.status)'), 401);
    assert.equal(await evaluate('document.querySelector("#login-email").labels[0].textContent'), 'Email');
    assert.equal(await evaluate('document.querySelector("#login-password").labels[0].textContent'), 'Password');
    await evaluate(`document.querySelector('button[aria-label="Show password"]').focus()`);
    await press('Enter', 'Enter', 13);
    await until(() => evaluate('document.querySelector("#login-password").type === "text"'), 'keyboard shows password');
    await press('Enter', 'Enter', 13);
    await until(() => evaluate('document.querySelector("#login-password").type === "password"'), 'keyboard hides password');
    for (const [selector, value] of [['input[type="email"]', fixture.users[0].email],
      ['input[type="password"]', 'fixture-password']]) {
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await send('Input.insertText', { text: value });
    }
    await clickButton('Sign in');
    await until(() => evaluate('location.pathname === "/"'), 'interactive sign-in retains onboarding');
    await send('Page.navigate', { url: origin + '/budget' });
    await until(() => evaluate(`[...document.querySelector(${JSON.stringify(selectPeriod)})?.options ?? []]
      .some(option => option.value === ${JSON.stringify(yenBudgetId)})`), 'owned budget available after session restoration');
    await evaluate(`(() => {
      const select = document.querySelector(${JSON.stringify(selectPeriod)});
      select.value = ${JSON.stringify(yenBudgetId)};
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await until(() => evaluate(`${budgetMetric('Spent')} === "¥150"`), 'owned balance restored with session');

    await openPlannerAs(1);
    await send('Page.navigate', { url: origin + '/goals' });
    await until(() => evaluate('location.pathname === "/goals" && document.body?.textContent.includes("No active goals yet")'), 'second account goals loaded');
    await clickButton('Save $100 for a weekend plan');
    const goalForm = '[...document.querySelectorAll("h2")].find(heading => heading.textContent === "New Goal")?.parentElement.parentElement';
    assert.equal(await evaluate(`(${goalForm}).querySelector('input[placeholder^="e.g."]').value`), 'Save $100 for a weekend plan');
    assert.equal(await evaluate(`(${goalForm}).querySelector('input[type="number"]').value`), '100');
    assert.equal(await evaluate(`(${goalForm}).querySelector("select").value`), 'dollars');
    await clickButton('Create Goal');
    await until(() => evaluate(`document.querySelector('section[aria-label="Save $100 for a weekend plan"]')?.textContent.includes("0 / 100 dollars")`),
      'goal created from the selected template');
    await evaluate(`(() => {
      Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
      const send = window.fetch.bind(window);
      window.fetch = (url, options) => {
        if (String(url).startsWith("/api/goals/") && options?.method === "PATCH") {
          window.fetch = send;
          window.goalSyncRejected = true;
          return Promise.resolve(new Response(null, { status: 503 }));
        }
        return send(url, options);
      };
    })()`);
    const increaseGoal = `document.querySelector('button[aria-label="Increase progress for Save $100 for a weekend plan"]')`;
    const templateGoalCard = `(${increaseGoal}).closest("section")`;
    await clickWhenEnabled(increaseGoal);
    await until(() => evaluate(`${templateGoalCard}.textContent.includes("1 / 100 dollars") &&
      ${templateGoalCard}.textContent.includes("saved on this device")`), 'offline check-in is labeled as a local draft');
    assert.equal(await evaluate(`(async () => {
      const rows = await new Promise((resolve, reject) => {
        const open = indexedDB.open("escapade-planner", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction("pending", "readonly").objectStore("pending").index("subject")
            .getAll(${JSON.stringify(fixture.users[1].id)});
          request.onsuccess = () => { db.close(); resolve(request.result); };
          request.onerror = () => { db.close(); reject(request.error); };
        };
      });
      const queued = rows.find(entry => entry.kind === "goal-progress");
      return queued && queued.version === 1 && queued.expectedCurrentValue === 0 && queued.currentValue === 1 &&
        queued.subject === ${JSON.stringify(fixture.users[1].id)};
    })()`), true, 'goal update is durably queued for its account');
    assert.equal(await evaluate(`(async () => {
      const { goals } = await (await fetch("/api/goals")).json();
      return goals.find(entry => entry.title === "Save $100 for a weekend plan").currentValue;
    })()`), 0, 'offline draft is not presented as a server update');
    await evaluate(`Object.defineProperty(navigator, "onLine", { configurable: true, value: true }); window.dispatchEvent(new Event("online"));`);
    const retryGoalSync = `[...${templateGoalCard}.querySelectorAll("button")].find(button => button.textContent === "Retry goal progress sync")`;
    await until(() => evaluate(`window.goalSyncRejected === true && Boolean(${retryGoalSync})`),
      'draft survives a failed reconnect sync');
    await until(() => evaluate(`(() => {
      ${retryGoalSync}?.click();
      return ${templateGoalCard}.textContent.includes("1 / 100 dollars") &&
        !${templateGoalCard}.textContent.includes("saved on this device");
    })()`), 'retry replays and clears the local goal draft');
    assert.equal(await evaluate(`(async () => {
      const { goals } = await (await fetch("/api/goals")).json();
      return goals.find(entry => entry.title === "Save $100 for a weekend plan").currentValue;
    })()`), 1);
    assert.equal(await evaluate(`(async () => {
      const response = await fetch("/api/goals");
      const { goals } = await response.json();
      const goal = goals.find(entry => entry.title === "Save $100 for a weekend plan");
      return fetch("/api/goals/" + encodeURIComponent(goal.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Escapade-Subject": ${JSON.stringify(fixture.users[1].id)} },
        body: JSON.stringify({ currentValue: 4, expectedCurrentValue: 1, status: "active" }),
      }).then(result => result.status);
    })()`), 200);
    await clickWhenEnabled(increaseGoal);
    await until(() => evaluate(`${templateGoalCard}.textContent.includes("2 / 100 dollars") &&
      ${templateGoalCard}.textContent.includes("Current saved progress: 4 / 100 dollars")`),
      'competing goal update is retained for explicit review');
    await clickButton('Discard device draft and use saved progress');
    await until(() => evaluate(`${templateGoalCard}.textContent.includes("4 / 100 dollars") &&
      !${templateGoalCard}.textContent.includes("saved on this device")`), 'explicit discard loads the saved progress');
    await clickWhenEnabled(increaseGoal);
    await until(() => evaluate(`${templateGoalCard}.textContent.includes("5 / 100 dollars")`),
      'check-in after conflict review advances the refreshed goal');

    await evaluate(`(() => {
      const send = window.fetch.bind(window);
      window.fetch = (url, options) => {
        if (String(url).startsWith("/api/goals/") && options?.method === "DELETE") {
          window.fetch = send;
          return Promise.resolve(new Response(null, { status: 503 }));
        }
        return send(url, options);
      };
    })()`);
    const deleteTemplateGoal = 'document.querySelector(\'button[aria-label="Delete Save $100 for a weekend plan"]\')';
    await clickWhenEnabled(deleteTemplateGoal);
    await until(() => evaluate('document.querySelector("[role=alert]")?.textContent.includes("Could not delete the goal")'),
      'failed deletion reports the error');
    assert.equal(await evaluate(`Boolean(${deleteTemplateGoal})`), true);
    await clickWhenEnabled(deleteTemplateGoal);
    await until(() => evaluate(`!${deleteTemplateGoal}`), 'retry removes the goal after the server confirms');

    assert.equal(await evaluate(`Boolean(${goal})`), false);
    await send('Page.navigate', { url: origin + '/budget' });
    await until(() => evaluate(`${budgetMetric('Limit')} === "$100.00"`), 'second account budget loaded');
    assert.equal(await evaluate(budgetMetric('Spent')), '$0.00');
    assert.equal(await evaluate(budgetMetric('Committed')), '$0.00');
    assert.equal(await evaluate(`Boolean(${projectedSpending})`), false);
    console.log('Verified Chromium spending pace display and budget isolation.');
    await setBrowserLanguage('de-DE');
    await send('Page.reload');
    await until(() => evaluate(`navigator.languages[0] === "de-DE" &&
      ${budgetMetric('Limit')} === "100,00\u00a0$" && ${budgetMetric('Spent')} === "0,00\u00a0$"`),
      'German currency display after hydration');
    await openPlannerAs(0);
    const plannerWeekMatches = firstDay => `(() => {
      const first = new Date();
      first.setHours(0, 0, 0, 0);
      first.setDate(first.getDate() - ((first.getDay() - ${firstDay} + 7) % 7));
      const last = new Date(first);
      last.setDate(last.getDate() + 6);
      const expected = new Intl.DateTimeFormat('de-DE', {
        calendar: 'gregory', month: 'short', day: 'numeric', year: 'numeric'
      }).formatRange(first, last);
      return document.querySelector("#planner-week")?.textContent === expected;
    })()`;
    await until(() => evaluate(plannerWeekMatches(1)), 'German planner week heading after hydration');
    const weekStartSelect = 'document.querySelector(\'select[aria-controls="planner-week"]\')';
    async function selectWeekStart(day) {
      await evaluate(`(() => {
        const field = ${weekStartSelect};
        field.value = "${day}";
        field.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
      await until(() => evaluate(plannerWeekMatches(day)), 'week display follows selected start day');
      const panels = await evaluate('[...document.querySelectorAll("section[aria-label]")].map(section => section.getAttribute("aria-label"))');
      assert.ok(panels.includes('Synced availability'), JSON.stringify(panels));
      assert.equal(new Set(panels).size, panels.length, 'duplicate planner panels after week change: ' + JSON.stringify(panels));
    }
    assert.equal(await evaluate(`${weekStartSelect}.options[0].textContent.trim()`), 'Sonntag');
    await selectWeekStart(0);
    await openPlannerAs(0);
    await until(() => evaluate(`${weekStartSelect}.value === "0" && (${plannerWeekMatches(0)})`),
      'Sunday start survives reload');
    await selectWeekStart(1);
    await clickButton('Manage account deletion request');
    await clickButton('Request account deletion');
    const privacy = 'document.querySelector(\'section[aria-label="Account privacy"]\')';
    await until(() => evaluate(`(() => {
      const back = [...${privacy}.querySelectorAll("button")].find(button => button.textContent.trim() === "Back");
      if (!back) return false;
      back.click();
      return true;
    })()`), 'back from deletion confirmation');
    await until(() => evaluate(`${privacy}.textContent.includes("No account deletion request is pending")`), 'confirmation declined');
    await clickButton('Request account deletion');
    await clickButton('Confirm deletion request');
    await until(() => evaluate(`${privacy}.textContent.includes("Account deletion request pending")`), 'deletion request pending');
    await openPlannerAs(1);
    await clickButton('Manage account deletion request');
    await until(() => evaluate(`${privacy}.textContent.includes("No account deletion request is pending")`), 'other account sees no request');
    await openPlannerAs(0);
    await clickButton('Manage account deletion request');
    await clickButton('Withdraw deletion request');
    await until(() => evaluate(`${privacy}.textContent.includes("No account deletion request is pending")`), 'request withdrawn');
    console.log('Verified Chromium deletion request confirmation, account isolation and withdrawal.');
    await fixture.withAvailabilityGrant(async (grantId, readRevokedAt) => {
      const sharing = 'document.querySelector(\'section[aria-label="Availability sharing"]\')';
      await clickButton('View sharing grants');
      await until(() => evaluate(`${sharing}.textContent.includes("browser-fixture-consumer")`), 'owner grant displayed');
      assert.equal(await evaluate(`${sharing}.querySelector("input[readonly]").value`), grantId);
      await clickButton('View access history');
      const accessRows = `${sharing}.querySelectorAll('[aria-label="Recent access times"] li').length`;
      await until(() => evaluate(`${accessRows} === 25`), 'first access history page displayed');
      await clickButton('Load older access times');
      await until(() => evaluate(`${accessRows} === 26 && !${sharing}.textContent.includes("Load older access times")`),
        'older access appended and final page reached');
      await clickButton('Revoke availability access');
      await clickButton('Keep access');
      await clickButton('Revoke availability access');
      await evaluate(`(() => {
        const original = window.fetch;
        window.fetch = async function(input, init) {
          const response = await original.call(this, input, init);
          if (String(input).startsWith("/api/v1/account/availability-grants?") && init?.method === "DELETE") {
            window.fetch = original;
            if (response.ok) throw new TypeError("Synthetic response loss after revocation");
          }
          return response;
        };
      })()`);
      await clickButton('Confirm revoke access');
      await until(() => evaluate(`${sharing}.querySelector('[role="alert"]')?.textContent.includes("Could not confirm revocation")`),
        'uncertain revocation reports the retry action');
      const originalRevocation = await readRevokedAt();
      assert.ok(originalRevocation, 'server committed the first revocation');
      await clickButton('Confirm revoke access');
      await until(() => evaluate(`${sharing}.textContent.includes("Access revoked")`), 'revocation displayed after retry');
      assert.equal(await readRevokedAt(), originalRevocation);
      assert.equal(await evaluate(accessRows), 26);

      assert.equal(await evaluate(`Boolean(${sharing}.querySelector("input[readonly]"))`), false);
      await openPlannerAs(1);
      await clickButton('View sharing grants');
      await until(() => evaluate(`${sharing}.textContent.includes("No availability sharing grants")`), 'foreign grants hidden');
      await openPlannerAs(0);
      await clickButton('View sharing grants');
      await until(() => evaluate(`${sharing}.textContent.includes("Access revoked")`), 'revocation persisted');
      await clickButton('Set up availability sharing');
      await until(() => evaluate(`Boolean(${sharing}.querySelector('select[name="consumer"] option[value=""]'))`), 'consent form rendered');
      await evaluate(`(() => {
        const form = ${sharing}.querySelector("form");
        const moment = hours => new Date(Date.now() + hours * 3600000).toISOString().slice(0, 16);
        form.elements.consumer.value = "fixture-consumer";
        form.elements.from.value = moment(1);
        form.elements.to.value = moment(2);
        form.elements.expiresAt.value = moment(3);
      })()`);
      await clickButton('Review sharing grant');
      await clickButton('Edit sharing details');
      assert.equal(await evaluate(`[...${sharing}.querySelectorAll("h3")].some(node => node.textContent === "fixture-consumer")`), false);
      await clickButton('Review sharing grant');
      await clickButton('Confirm sharing grant');
      await until(() => evaluate(`${sharing}.textContent.includes("Availability grant saved")`), 'consented grant saved');
      await openPlannerAs(0);
      await clickButton('View sharing grants');
      await until(() => evaluate(`[...${sharing}.querySelectorAll("h3")].some(node => node.textContent === "fixture-consumer")`),
        'consented grant persisted');
    });
    await fixture.withReservationEligibility(async inventoryCode => {
      const reservations = 'document.querySelector(\'section[aria-label="Internal reservations"]\')';
      async function createHoldInPlanner(loseResponse = false) {
        const field = 'document.querySelector("input[name=inventoryCode]")';
        if (loseResponse) {
          await evaluate(`(() => {
            const fetchOriginal = window.fetch.bind(window);
            window.holdAttempts = [];
            window.fetch = async (url, options) => {
              const response = await fetchOriginal(url, options);
              if (url === '/api/v1/reservations' && options?.method === 'POST') {
                window.holdAttempts.push({
                  status: response.status,
                  operationId: JSON.parse(options.body).operationId
                });
                if (window.holdAttempts.length === 1 && response.status === 201) {
                  throw new TypeError('Simulated response loss after hold creation');
                }
              }
              return response;
            };
          })()`);
        }
        await until(() => evaluate(`Boolean(${field})`), 'eligible hold controls visible');
        await evaluate(`${field}.focus()`);
        await send('Input.insertText', { text: inventoryCode });
        await clickButton('Request hold');
        if (loseResponse) {
          await until(() => evaluate(`${reservations}?.textContent.includes("Retry with the same inventory code and quantity.")`),
            'planner reports response loss');
          assert.equal(await evaluate(`${field}.value`), inventoryCode);
          assert.equal(await evaluate(`${reservations}.querySelector('input[type="number"]').value`), '1');
          await clickButton('Request hold');
        }
        await until(() => evaluate(`${reservations}?.textContent.includes("Places held.")`), 'hold requested in planner');
        if (loseResponse) {
          assert.deepEqual(await evaluate('window.holdAttempts.map(attempt => attempt.status)'), [201, 200]);
          assert.equal(await evaluate('Boolean(window.holdAttempts[0].operationId) && window.holdAttempts[0].operationId === window.holdAttempts[1].operationId'), true);
          assert.equal(await evaluate(`[...${reservations}.querySelectorAll("button")].filter(button => button.textContent === "Release hold").length`), 1);
        }
      }
      await openPlannerAs(0);
      await createHoldInPlanner(true);
      await until(() => evaluate(`${reservations}?.textContent.includes("held · 1 place")`), 'owned hold visible');
      await verifyGermanTimestamp(`${reservations}.querySelector("time")`, {}, 'hold expiry uses German formatting');
      await setFixtureSession(fixture.inventoryOperatorCookie);
      await send('Page.navigate', { url: origin + '/operations/inventory' });
      const createInventory = 'document.querySelector(\'section[aria-labelledby="inventory-operations-heading"] details\')';
      await until(() => evaluate(`Boolean(${createInventory})`), 'inventory creation controls loaded');
      await evaluate(`${createInventory}.querySelector("summary").click()`);
      for (const [name, value] of [['capacity', '2'], ['currency', 'USD'], ['price', '10.75']]) {
        await evaluate(`${createInventory}.querySelector('input[name="${name}"]').focus()`);
        await send('Input.insertText', { text: value });
      }
      await clickButton('Create inactive inventory');
      await until(() => evaluate(`document.body?.textContent.includes("Inventory created.") &&
        document.body.textContent.includes("Paused inventory · 2 places")`), 'operator created inactive inventory');
      async function changeInventoryFromScreen(active) {
        await setFixtureSession(fixture.inventoryOperatorCookie);
        await send('Page.navigate', { url: origin + '/operations/inventory' });
        const codeInput = 'document.querySelector(\'section[aria-labelledby="inventory-operations-heading"] input\')';
        await until(() => evaluate(`Boolean(${codeInput})`), 'inventory operator screen loaded');
        await evaluate(`${codeInput}.focus()`);
        await send('Input.insertText', { text: inventoryCode });
        await clickButton('Look up inventory');
        await clickButton(active ? 'Reopen inventory' : 'Pause inventory');
        await clickButton('Keep inventory status');
        await clickButton(active ? 'Reopen inventory' : 'Pause inventory');
        await clickButton(active ? 'Confirm inventory reopening' : 'Confirm inventory pause');
        const notice = active ? 'Inventory reopened.' : 'Inventory paused.';
        await until(() => evaluate(`document.body?.textContent.includes(${JSON.stringify(notice)})`), notice);
      }
      async function verifyPausedHold() {
        await changeInventoryFromScreen(false);
        await openPlannerAs(0);
        await until(() => evaluate(`${reservations}?.textContent.includes("paused · 1 place")`), 'paused hold shown');
        const pausedRow = `[...${reservations}.querySelectorAll("li")].find(row => row.textContent.includes("paused · 1 place"))`;
        const actions = await evaluate(`[...(${pausedRow}).querySelectorAll("button")].map(button => button.textContent)`);
        assert.deepEqual(actions, ['Release hold']);
        assert.equal(await evaluate(`(${pausedRow}).textContent.includes("Quoted total")`), true);
      }
      await verifyPausedHold();
      await changeInventoryFromScreen(true);
      await openPlannerAs(0);
      await until(() => evaluate(`${reservations}?.textContent.includes("held · 1 place")`), 'reopened hold shown');
      await clickButton('Confirm reservation');
      await clickButton('Keep current status');
      await clickButton('Confirm reservation');
      await clickButton('Continue with confirm');
      await until(() => evaluate(`${reservations}?.textContent.includes("Reservation confirmed.")`), 'quoted reservation confirmed');
      await clickButton('Cancel reservation');
      await clickButton('Continue with cancel');
      await until(() => evaluate(`${reservations}?.textContent.includes("Reservation cancelled.")`), 'reservation cancelled');
      await openPlannerAs(0);
      await evaluate(`(() => {
        const fetchOriginal = window.fetch.bind(window);
        window.holdAttempts = [];
        window.fetch = async (url, options) => {
          const response = await fetchOriginal(url, options);
          if (url !== '/api/v1/reservations' || options?.method !== 'POST') return response;
          const { inventoryId, operationId } = JSON.parse(options.body);
          window.holdAttempts.push({ status: response.status, operationId });
          if (window.holdAttempts.length !== 1 || response.status !== 201) return response;
          const { hold } = await response.json();
          const release = await fetchOriginal(url, {
            method: 'DELETE', headers: options.headers,
            body: JSON.stringify({ inventoryId, holdId: hold.id, confirmed: true, action: 'release' })
          });
          if (!release.ok) throw new Error('Could not release synthetic hold');
          return new Response(null, { status: 500 });
        };
      })()`);
      const inventoryField = 'document.querySelector("input[name=inventoryCode]")';
      await until(() => evaluate(`Boolean(${inventoryField})`), 'eligible hold controls visible');
      await evaluate(`${inventoryField}.focus()`);
      await send('Input.insertText', { text: inventoryCode });
      await clickButton('Request hold');
      await until(() => evaluate(`${reservations}?.textContent.includes("Could not verify the hold.")`), 'server failure reports uncertainty');
      await clickButton('Request hold');
      await until(() => evaluate(`${reservations}?.textContent.includes("The previous hold is closed.")`), 'closed hold allows a new request');
      await until(() => evaluate(`${reservations}?.textContent.includes("released · 1 place")`), 'closed hold history refreshed');
      await clickButton('Request hold');
      await until(() => evaluate(`${reservations}?.textContent.includes("Places held.")`), 'fresh hold requested');
      assert.deepEqual(await evaluate('window.holdAttempts.map(attempt => attempt.status)'), [201, 409, 201]);
      assert.equal(await evaluate(`window.holdAttempts[0].operationId === window.holdAttempts[1].operationId &&
        window.holdAttempts[1].operationId !== window.holdAttempts[2].operationId`), true);
      await verifyPausedHold();
      await clickButton('Release hold');
      await clickButton('Continue with release');
      await until(() => evaluate(`${reservations}?.textContent.includes("Hold released.")`), 'hold released');
      await openPlannerAs(1);
      await evaluate('fetch("/api/v1/reservations").catch(() => null)');
      assert.equal(await evaluate(`Boolean(${reservations})`), false);
    });
    const merchantName = 'Synthetic Chromium merchant';
    await send('Page.navigate', { url: origin + '/merchant/application' });
    const merchantForm = 'document.querySelector(\'section[aria-labelledby="merchant-application-heading"]\')';
    await until(() => evaluate(`Boolean(${merchantForm}?.querySelector("input"))`), 'merchant application form loaded');
    await evaluate(`${merchantForm}.querySelector("input").focus()`);
    await send('Input.insertText', { text: merchantName });
    await clickButton('Submit merchant application');
    await until(() => evaluate(`${merchantForm}?.querySelector('[role="status"]')?.textContent === "Pending review"`),
      'merchant application pending');
    await setFixtureSession(fixture.inventoryOperatorCookie);
    await send('Page.navigate', { url: origin + '/operations/merchant-applications' });
    const merchantReview = 'document.querySelector(\'section[aria-labelledby="merchant-review-heading"]\')';
    await until(() => evaluate(`${merchantReview}?.textContent.includes(${JSON.stringify(merchantName)})`), 'reviewer sees applicant');
    assert.equal(await evaluate(`${merchantReview}.textContent.includes("Reviewer fixture")`), false);
    await clickButton('Decline application');
    await clickButton('Keep application pending');
    await clickButton('Decline application');
    await clickButton('Confirm merchant decline');
    await until(() => evaluate(`${merchantReview}?.textContent.includes("No pending merchant applications.")`),
      'merchant decision clears review queue');
    await setFixtureSession(fixture.cookies[1]);
    await send('Page.navigate', { url: origin + '/merchant/application' });
    await until(() => evaluate(`${merchantForm}?.querySelector('[role="status"]')?.textContent === "Declined"`),
      'applicant sees reviewed status');
    assert.equal(await evaluate('Boolean(document.querySelector("#merchant-listing-drafts-heading"))'), false);
    await setFixtureSession(fixture.cookies[0]);
    await send('Page.navigate', { url: origin + '/merchant/application' });
    const draftsPanel = 'document.querySelector(\'section[aria-labelledby="merchant-listing-drafts-heading"]\')';
    await until(() => evaluate(`Boolean(${draftsPanel}?.querySelector('input[name="title"]'))`), 'approved applicant can create drafts');
    const browserDraft = 'Synthetic browser-only listing draft';
    await evaluate(`${draftsPanel}.querySelector('input[name="title"]').focus()`);
    await send('Input.insertText', { text: browserDraft });
    await evaluate(`${draftsPanel}.querySelector('textarea[name="description"]').focus()`);
    await send('Input.insertText', { text: 'Synthetic private description.' });
    await evaluate(`${draftsPanel}.querySelector('input[name="referralUrl"]').focus()`);
    await send('Input.insertText', { text: 'https://merchant.example/weekend' });
    await clickButton('Save listing draft');
    await until(() => evaluate(`${draftsPanel}?.querySelector("ul")?.textContent.includes(${JSON.stringify(browserDraft)})`),
      'listing draft saved to the owner list');
    await clickButton('Edit listing draft');
    await evaluate(`${draftsPanel}.querySelector('input[name="title"]').focus()`);
    await evaluate(`${draftsPanel}.querySelector('input[name="title"]').select()`);
    await send('Input.insertText', { text: 'Edited browser listing draft' });
    await clickButton('Save listing changes');
    await until(() => evaluate(`${draftsPanel}?.querySelector("ul")?.textContent.includes("Edited browser listing draft")`),
      'edited listing draft saved to the owner list');
    await clickButton('Submit for review');
    await clickButton('Cancel submission');
    await clickButton('Submit for review');
    await clickButton('Confirm review submission');
    await until(() => evaluate(`${draftsPanel}?.querySelector("ul")?.textContent.includes("Submitted for internal review")`),
      'submitted listing shows its review status');
    await setFixtureSession(fixture.inventoryOperatorCookie);
    await send('Page.navigate', { url: origin + '/operations/merchant-listing-reviews' });
    const listingReview = 'document.querySelector("#merchant-listing-review-heading")?.parentElement';
    await until(() => evaluate(`${listingReview}?.textContent.includes("Edited browser listing draft")`),
      'reviewer sees the submitted listing');
    await clickButton('Approve listing');
    await clickButton('Keep listing pending');
    await clickButton('Approve listing');
    await clickButton('Confirm listing approval');
    await until(() => evaluate(`${listingReview}?.textContent.includes("No pending merchant listings.")`),
      'approved listing leaves the review queue');
    await setFixtureSession(fixture.cookies[0]);
    await send('Page.navigate', { url: origin + '/merchant/application' });
    await until(() => evaluate(`${draftsPanel}?.querySelector("ul")?.textContent.includes("Approved in internal review")`),
      'merchant sees the recorded decision after navigation');
    await clickButton('Publish listing');
    await clickButton('Cancel publication change');
    await clickButton('Publish listing');
    await clickButton('Confirm publication');
    await until(() => evaluate(`${draftsPanel}?.querySelector("ul")?.textContent.includes("Published to the catalog cohort")`),
      'merchant sees publication status');
    await setFixtureSession(fixture.cookies[1]);
    await send('Page.navigate', { url: origin + '/merchant/listings' });
    const listingCatalog = 'document.querySelector("#merchant-catalog-heading")?.parentElement';
    await until(() => evaluate(`${listingCatalog}?.textContent.includes("Edited browser listing draft")`), 'cohort sees the published listing');
    const referralLink = `${listingCatalog}.querySelector('li a')`;
    assert.equal(await evaluate(`${referralLink}.getAttribute("href")`), 'https://merchant.example/weekend');
    assert.equal(await evaluate(`${referralLink}.getAttribute("rel")`), 'noreferrer');

    await setFixtureSession(fixture.cookies[0]);
    await send('Page.navigate', { url: origin + '/merchant/application' });
    await until(() => evaluate(`${draftsPanel}?.querySelector("ul")?.textContent.includes("Published to the catalog cohort")`),
      'publication state persists on return');
    await clickButton('Unpublish listing');
    await clickButton('Confirm unpublish');
    await until(() => evaluate(`${draftsPanel}?.querySelector('[role="status"]')?.textContent === "Listing unpublished."`),
      'merchant confirms unpublish');
    await setFixtureSession(fixture.cookies[1]);
    await send('Page.navigate', { url: origin + '/merchant/listings' });
    await until(() => evaluate(`${listingCatalog}?.textContent.includes("No published merchant listings.")`), 'unpublished listing leaves the catalog');
    await setFixtureSession(fixture.cookies[0]);
    await send('Page.navigate', { url: origin + '/merchant/application' });
    await until(() => evaluate(`${draftsPanel}?.querySelector("ul")?.textContent.includes("Edited browser listing draft")`),
      'unpublished listing remains editable by the merchant');
    await clickButton('Withdraw listing draft');
    await clickButton('Keep listing draft');
    await clickButton('Withdraw listing draft');
    await clickButton('Confirm withdrawal');
    await until(() => evaluate(`${draftsPanel}?.textContent.includes("No listing drafts.")`), 'withdrawn listing draft removed');
    await send('Page.navigate', { url: origin + '/merchant/application?fixture=drafts' });
    await until(() => evaluate(`${draftsPanel}?.textContent.includes("No listing drafts.")`), 'withdrawal survives navigation');
    await fixture.withPrivateGroupEligibility(async () => {
      const groupPanel = 'document.querySelector(\'section[aria-label="Private planning groups"]\')';
      const groupName = 'Browser private group';
      const sharedTitle = 'Browser private group shared slot';
      const weekSlot = new Date();
      weekSlot.setDate(weekSlot.getDate() - (weekSlot.getDay() + 6) % 7);
      weekSlot.setHours(4, 10, 0, 0);
      await fixture.createSlot({ operationId: crypto.randomUUID(), title: sharedTitle, startsAt: weekSlot.toISOString(),
        endsAt: new Date(+weekSlot + 10 * 60_000).toISOString(), timeZone: 'UTC' });
      await openPlannerAs(0);
      await until(() => evaluate(`Boolean(${groupPanel}?.querySelector("input[name=groupName]"))`), 'eligible group controls');
      await evaluate(`${groupPanel}.querySelector("input[name=groupName]").focus()`);
      await send('Input.insertText', { text: groupName });
      await clickButton('Create private group');
      await until(() => evaluate(`${groupPanel}?.textContent.includes("Browser private group · owner")`), 'private group created');
      const manage = `[...${groupPanel}.querySelectorAll("details")].find(details =>
        details.querySelector("summary").textContent === "Manage Browser private group invitations")`;
      await evaluate(`${manage}.querySelector("summary").click()`);
      await evaluate(`${manage}.querySelector("input").focus()`);
      await send('Input.insertText', { text: fixture.users[1].id });
      const groupButton = buttonText => evaluate(`[...${manage}.querySelectorAll("button")]
        .find(button => button.textContent.trim() === ${JSON.stringify(buttonText)}).click()`);
      await groupButton('Invite member');
      await until(() => evaluate(`${groupPanel}.textContent.includes("Invitation available to the selected account.")`), 'owner sent private invitation');
      await groupButton('Revoke access');
      await groupButton('Confirm revoke access');
      await until(() => evaluate(`${groupPanel}.textContent.includes("Group access revoked.")`), 'owner revoked private invitation');
      await openPlannerAs(1);
      await until(() => evaluate(`Boolean(${groupPanel})`), 'invitee group controls loaded');
      assert.equal(await evaluate(`${groupPanel}.textContent.includes("Browser private group")`), false);
      await openPlannerAs(0);
      await until(() => evaluate(`Boolean(${groupPanel} && ${manage})`), 'owner group controls reloaded');
      await evaluate(`${manage}.querySelector("summary").click(); ${manage}.querySelector("input").focus()`);
      await send('Input.insertText', { text: fixture.users[1].id });
      await groupButton('Invite member');
      await until(() => evaluate(`${groupPanel}.textContent.includes("Invitation available to the selected account.")`), 'owner reissued private invitation');
      const messagePanel = `${groupPanel}.querySelector('section[aria-label="Group messages"]')`;
      const sharedMessage = 'Synthetic browser group message';
      await clickButton('View messages for Browser private group');
      await until(() => evaluate(`Boolean(${messagePanel}?.querySelector("textarea"))`), 'owner message composer');
      await evaluate(`${messagePanel}.querySelector("textarea").focus()`);
      await send('Input.insertText', { text: sharedMessage });
      await clickButton('Send to group');
      await until(() => evaluate(`${messagePanel}?.textContent.includes(${JSON.stringify(sharedMessage)})`), 'owner sent group message');
      await verifyGermanTimestamp(`${messagePanel}.querySelector("time")`, {}, 'message timestamp uses German formatting');
      await clickButton('View itinerary for Browser private group');
      await until(() => evaluate(`[...${groupPanel}.querySelectorAll("select option")]
        .some(option => option.textContent.includes(${JSON.stringify(sharedTitle)}))`), 'shareable synced slot loaded');
      await evaluate(`(() => {
        const option = [...${groupPanel}.querySelectorAll("select option")]
          .find(option => option.textContent.includes(${JSON.stringify(sharedTitle)}));
        const select = option.parentElement;
        select.value = option.value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
      await clickButton('Share selected activity');
      await until(() => evaluate(`${groupPanel}.textContent.includes("Activity shared.")`), 'owner shared the synced activity');
      await verifyGermanTimestamp(`${groupPanel}.querySelector('time[datetime="${weekSlot.toISOString()}"]')`, {
        timeZone: "UTC", calendar: "gregory", month: "short", day: "numeric",
        hour: "numeric", minute: "2-digit", timeZoneName: "short",
      }, 'shared activity uses German formatting and its recorded time zone');
      await openPlannerAs(1);
      await until(() => evaluate(`${groupPanel}?.textContent.includes("Browser private group · viewer invitation")`), 'private invitation shown');
      await clickButton('Accept invitation');
      await until(() => evaluate(`${groupPanel}?.textContent.includes("Browser private group · viewer") &&
        !${groupPanel}.textContent.includes("viewer invitation")`), 'private invitation accepted');
      await evaluate(`[...${groupPanel}.querySelectorAll("summary")]
        .find(node => node.textContent === "Report a concern about Browser private group").click()`);
      await evaluate(`${groupPanel}.querySelector('select[name="category"]').value = "SPAM"`);
      await clickButton('Submit group report');
      await until(() => evaluate(`${groupPanel}.querySelector('[role="status"]')?.textContent === "Group report submitted."`),
        'private group report accepted');
      await clickButton('View messages for Browser private group');
      await until(() => evaluate(`${messagePanel}?.textContent.includes(${JSON.stringify(sharedMessage)})`), 'viewer read group message');
      assert.equal(await evaluate(`Boolean(${messagePanel}.querySelector("textarea"))`), false);
      assert.equal(await evaluate(`${messagePanel}.textContent.includes("Withdraw message")`), false);
      await openPlannerAs(0);
      await until(() => evaluate(`${groupPanel}?.textContent.includes("Browser private group · owner")`), 'owner group reopened');
      await clickButton('View messages for Browser private group');
      await until(() => evaluate(`${messagePanel}?.textContent.includes(${JSON.stringify(sharedMessage)})`), 'owner opened sent message');
      await clickButton('Withdraw message');
      await clickButton('Confirm withdrawal');
      await until(() => evaluate(`${messagePanel}?.textContent.includes("No group messages yet.")`), 'owner withdrew message');
      await send('Page.navigate', { url: origin + '/budget' });
      await until(() => evaluate(`[...document.querySelector(${JSON.stringify(selectPeriod)})?.options ?? []]
        .some(option => option.value === ${JSON.stringify(fixture.itineraryBudgetId)})`), 'USD budget is available');
      await evaluate(`(() => {
        const select = document.querySelector(${JSON.stringify(selectPeriod)});
        select.value = ${JSON.stringify(fixture.itineraryBudgetId)};
        select.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
      const expenseRow = `[...${history}.querySelectorAll("li")].find(row => row.textContent.includes("Admission"))`;
      await until(() => evaluate(`Boolean(${history} && (${expenseRow})?.textContent.includes("Split with a private group"))`),
        'eligible group split action shown on the source expense');
      await evaluate(`[...(${expenseRow}).querySelectorAll("button")]
        .find(button => button.textContent === "Split with a private group").click()`);
      const splitForm = 'document.querySelector(\'form[aria-label="Save group expense split"]\')';
      await evaluate(`(() => {
        const select = ${splitForm}.querySelector("select");
        select.value = [...select.options].find(option => option.textContent === ${JSON.stringify(groupName)}).value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        ${splitForm}.querySelector("textarea").focus();
      })()`);
      await send('Input.insertText', { text: fixture.users[1].id });
      await until(() => evaluate(`${splitForm}.querySelector('[role="status"]')?.textContent.includes("and 1 share at")`),
        'odd expense split preview shows both share amounts');
      await clickButton('Confirm and save split');
      await until(() => evaluate(`${splitForm}.textContent.includes("Group expense split saved.")`), 'group expense split saved in browser');
      const [ownerExpenseShare, viewerExpenseShare] = await fixture.readPrivateGroupExpenseShares(groupName);
      await openPlannerAs(1);
      assert.notEqual(ownerExpenseShare.amountMinor, viewerExpenseShare.amountMinor);
      async function verifyExpenseShare(share) {
        await clickButton('View expense shares for Browser private group');
        await until(() => evaluate(`(() => {
          const rows = document.querySelectorAll('section[aria-label="Your group expense shares"] li');
          const expected = new Intl.NumberFormat(navigator.languages, { style: "currency", currency: "USD" })
            .format(${Number(share.amountMinor) / 100});
          return rows.length === 1 && rows[0].querySelector("span").textContent.trim() === expected;
        })()`), 'only the signed-in participant expense share is shown');
      }
      await verifyExpenseShare(viewerExpenseShare);
      await openPlannerAs(0);
      await verifyExpenseShare(ownerExpenseShare);
      assert.equal(viewerExpenseShare.canWithdraw, false);
      await clickButton('Withdraw split');
      await clickButton('Keep split');
      await clickButton('Withdraw split');
      await clickButton('Confirm withdraw split');
      await until(() => evaluate('document.body.textContent.includes("Expense split withdrawn.")'), 'owner withdrew expense split');
      await openPlannerAs(1);
      await clickButton('View expense shares for Browser private group');
      await until(() => evaluate('document.body.textContent.includes("No expense shares on this page.")'), 'viewer no longer sees withdrawn split');
      await openPlannerAs(1);
      await clickButton('View itinerary for Browser private group');
      await until(() => evaluate(`[...${groupPanel}.querySelectorAll("p")]
        .some(item => item.textContent === ${JSON.stringify(sharedTitle)})`), 'viewer sees the shared activity');
      assert.equal(await evaluate(`[...${groupPanel}.querySelectorAll("button")]
        .some(button => button.textContent.includes("Share selected activity"))`), false);
      await openPlannerAs(0);
      await clickButton('View itinerary for Browser private group');
      await clickButton('Withdraw ' + sharedTitle);
      await clickButton('Confirm withdraw activity');
      await until(() => evaluate(`${groupPanel}.textContent.includes("Shared activity withdrawn.")`), 'owner withdrew shared activity');
      await openPlannerAs(1);
      await clickButton('View itinerary for Browser private group');
      await until(() => evaluate(`${groupPanel}.textContent.includes("No shared activities this week.")`), 'viewer sees withdrawal');
      await clickButton('Leave group');
      await clickButton('Stay in group');
      await clickButton('Leave group');
      await clickButton('Confirm leave group');
      await until(() => evaluate(`!${groupPanel}?.textContent.includes("Browser private group")`), 'private group left');
      const editorTitle = 'Browser editor-owned slot';
      const editorSlot = await fixture.createSlot({ operationId: crypto.randomUUID(), title: editorTitle,
        startsAt: weekSlot.toISOString(), endsAt: new Date(+weekSlot + 10 * 60_000).toISOString(), timeZone: 'UTC' }, 1);
      await openPlannerAs(0);
      await until(() => evaluate(`Boolean(${groupPanel} && ${manage})`), 'owner invitation controls available');
      await evaluate(`${manage}.querySelector("summary").click(); ${manage}.querySelector("input").focus()`);
      await send('Input.insertText', { text: fixture.users[1].id });
      await evaluate(`${manage}.querySelector("select").value = "EDITOR"`);
      await groupButton('Invite member');
      await until(() => evaluate(`${groupPanel}.textContent.includes("Invitation available to the selected account.")`), 'owner invited editor');
      await openPlannerAs(1);
      await clickButton('Accept invitation');
      await until(() => evaluate(`${groupPanel}?.textContent.includes("Browser private group · editor") &&
        !${groupPanel}.textContent.includes("editor invitation")`), 'editor accepted invitation');
      await clickButton('View itinerary for Browser private group');
      const slotId = JSON.stringify(editorSlot.id);
      await until(() => evaluate(`[...${groupPanel}.querySelectorAll("select option")].some(option => option.value === ${slotId})`),
        'editor slot available for sharing');
      await evaluate(`(() => {
        const option = [...${groupPanel}.querySelectorAll("select option")].find(option => option.value === ${slotId});
        option.parentElement.value = option.value;
        option.parentElement.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
      await clickButton('Share selected activity');
      await clickButton('Withdraw ' + editorTitle);
      await clickButton('Confirm withdraw activity');
      await until(() => evaluate(`${groupPanel}.textContent.includes("Shared activity withdrawn.")`), 'editor withdrew their publication');
      await setFixtureSession(fixture.reviewCookie);
      await send('Page.navigate', { url: origin + '/operations/group-reports' });
      await until(() => evaluate(`document.querySelector("#group-report-heading")?.textContent === "Group report review" &&
        document.querySelector("#group-report-heading")?.parentElement.textContent.includes("Spam")`), 'operator review queue displays pending report');
      await clickButton('Acknowledge report');
      await clickButton('Cancel');
      await clickButton('Escalate report');
      await clickButton('Confirm escalation');
      await until(() => evaluate(`document.body?.textContent.includes("Report escalated.") &&
        document.body.textContent.includes("No pending reports on this page.")`), 'escalated report leaves the pending queue');
      await clickButton('Escalated reports');
      await clickButton('Pause group sharing');
      await clickButton('Confirm pause');
      await until(() => evaluate('document.body?.textContent.includes("Group sharing paused.")'), 'group sharing paused from operator screen');
      await clickButton('Resolve escalation');
      await clickButton('Confirm resolution');
      await until(() => evaluate(`document.body?.textContent.includes("Escalation resolved.") &&
        document.body.textContent.includes("No escalated reports on this page.")`), 'resolved report leaves the escalation queue');
      await openPlannerAs(1);
      await until(() => evaluate('document.body?.textContent.includes("Group sharing is paused.")'), 'member sees paused group');
      assert.equal(await evaluate('document.body.textContent.includes("View itinerary for Browser private group")'), false);
      await setFixtureSession(fixture.reviewCookie);
      await send('Page.navigate', { url: origin + '/operations/group-reports' });
      await clickButton('Paused groups');
      await clickButton('Resume group sharing');
      await clickButton('Confirm resume');
      await until(() => evaluate(`document.body?.textContent.includes("Group sharing resumed.") &&
        document.body.textContent.includes("No paused groups on this page.")`), 'resolved group remains discoverable for resume');
    });
    await openPlannerAs(0);
    console.log('Verified Chromium private group creation, invitation acceptance and confirmed departure.');
    const accountIds = fixture.users.map(user => user.id);
    const discarded = fixture.users.map(user => ({ ...queued, subject: user.id, operationId: crypto.randomUUID() }));
    const queuedAvailabilityExport = {
      kind: 'availability', version: 1, subject: accountIds[0], operationId: 'availability-export-operation',
      expectedRevision: 0, availability: { timeZone: 'UTC', windows: [] },
    };
    const queuedPreferencesExport = {
      kind: 'preferences', version: 1, subject: accountIds[0], operationId: 'preferences-export-operation',
      expectedRevision: 0, preferences: { interests: [], vibes: [], travelMode: 'standard' },
    };
    const queuedGoalProgressExport = {
      kind: 'goal-progress', version: 1, subject: accountIds[0], operationId: 'goal-progress-export-operation',
      goalId: 'goal-export', expectedCurrentValue: 1, currentValue: 2, status: 'active',
    };
    await send('Network.setBlockedURLs', { urls: [
      'https://*', origin + '/api/v1/planner/slots*', origin + '/api/v1/planner/availability', origin + '/api/v1/planner/preferences',
    ] });
    const seedPending = rows => evaluate(`new Promise((resolve, reject) => {
      const open = indexedDB.open("escapade-planner", 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("pending", "readwrite");
        for (const row of ${JSON.stringify(rows)}) tx.objectStore("pending").put(row);
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    })`);
    await seedPending([...discarded, queuedAvailabilityExport, queuedPreferencesExport, queuedGoalProgressExport]);
    await openPlannerAs(0);
    await clickButton('Discard pending activity changes');
    await clickButton('Keep pending changes');
    assert.ok((await queue()).some(row => row.operationId === discarded[0].operationId));
    await clickButton('Discard pending activity changes');
    await clickButton('Confirm discard pending changes');
    await until(async () => !(await queue()).some(row => row.operationId === discarded[0].operationId), 'owner queue cleared');
    assert.ok((await queue()).some(row => row.operationId === queuedAvailabilityExport.operationId),
      'discarding activity requests preserves the separately queued availability draft');
    assert.ok((await queue()).some(row => row.operationId === queuedPreferencesExport.operationId),
      'discarding activity requests preserves the separately queued preferences draft');
    assert.ok((await queue()).some(row => row.operationId === queuedGoalProgressExport.operationId),
      'discarding activity requests preserves the separately queued goal progress draft');
    assert.ok((await queue()).some(row => row.operationId === discarded[1].operationId));
    // Left in place, these drafts would conflict with saved settings and lock later settings checks.
    await evaluate(`new Promise((resolve, reject) => {
      const open = indexedDB.open("escapade-planner", 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("pending", "readwrite");
        for (const row of ${JSON.stringify([queuedAvailabilityExport, queuedPreferencesExport])}) {
          tx.objectStore("pending").delete([row.subject, row.operationId]);
        }
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    })`);
    const damagedPlannerEntry = { kind: 'create', version: 2, subject: fixture.users[0].id,
      operationId: 'future-planner-operation', title: 'Unsupported queue entry',
      startsAt: '2026-12-01T09:00:00.000Z', endsAt: '2026-12-01T10:00:00.000Z', timeZone: 'UTC' };
    await evaluate(`(() => {
      const original = window.fetch.bind(window);
      window.damagedPlannerReplayCount = 0;
      window.fetch = (input, options) => {
        if (String(input).includes('/api/v1/planner/slots') && options?.body?.includes('future-planner-operation')) {
          window.damagedPlannerReplayCount++;
        }
        return original(input, options);
      };
    })()`);
    await seedPending([damagedPlannerEntry]);
    await evaluate('window.dispatchEvent(new Event("online"))');
    await until(() => evaluate('document.querySelector("#synced-schedule")?.textContent.includes("Unsupported or damaged planner update")'),
      'unsupported planner queue entry has a safe recovery message');
    assert.equal(await evaluate('window.damagedPlannerReplayCount'), 0,
      'unsupported planner queue entry is not sent to the API');
    await clickButton('Discard damaged update');
    await until(() => evaluate('document.activeElement === document.querySelector("#synced-schedule h2")'),
      'keyboard focus returns to the planner heading after a damaged update is removed');
    await until(async () => !(await queue()).some(row => row.operationId === damagedPlannerEntry.operationId),
      'unsupported planner queue entry can be discarded');
    assert.deepEqual(await fixture.verify(title, day), []);
    console.log('Verified Chromium account-scoped pending queue removal.');
    const browserState = 'JSON.parse(localStorage.getItem("escapade-v2-auth-storage")).state';
    const emails = fixture.users.map(user => user.email);
    const distantEvent = 'http-itinerary-saved-far-away';
    await evaluate(`(() => {
      const name = "escapade-v2-auth-storage";
      const envelope = JSON.parse(localStorage.getItem(name));
      envelope.state.accounts[${JSON.stringify(accountIds[0])}].savedEventIds = [${JSON.stringify(distantEvent)}];
      localStorage.setItem(name, JSON.stringify(envelope));
    })()`);
    async function openSaved(label) {
      const query = '?fixture=' + ++navigation;
      await send('Page.navigate', { url: origin + '/saved' + query });
      await until(() => evaluate(`location.pathname === "/saved" && location.search === ${JSON.stringify(query)}
        && document.body?.textContent.includes(${JSON.stringify(label)})`), label);
    }
    await openSaved('Synthetic art itinerary saved far away');
    const eventLocaleMatches = (detailed) => `(async () => {
      const response = await fetch("/api/events?id=" + ${JSON.stringify(distantEvent)});
      const { events: [event] } = await response.json();
      if (!event) return false;
      const dateOptions = ${detailed ? '{ dateStyle: "full", timeStyle: "short" }' :
        '{ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }'};
      const expectedDate = new Intl.DateTimeFormat("de-DE", dateOptions).format(new Date(event.startDateTime));
      const expectedPrice = new Intl.NumberFormat("de-DE", { style: "currency", currency: "JPY", currencyDisplay: "code" })
        .format(event.cost);
      return [...document.querySelectorAll("time")].some(node => node.textContent === expectedDate) &&
        document.body.textContent.includes(expectedPrice);
    })()`;
    await setBrowserLanguage('de-DE');
    await openSaved('Synthetic art itinerary saved far away');
    await until(() => evaluate(eventLocaleMatches(false)), 'saved catalog date and JPY amount follow the browser locale');
    await send('Page.navigate', { url: origin + '/events/' + distantEvent });
    await until(() => evaluate(eventLocaleMatches(true)), 'event details use the same browser locale');
    await setBrowserLanguage('en-US');
    await openSaved('Synthetic art itinerary saved far away');

    const addListing = 'document.querySelector(\'button[title="Add to My Week"]\')';
    await evaluate(`${addListing}.focus()`);
    await press('Enter', 'Enter', 13);
    await until(() => evaluate('document.activeElement.getAttribute("aria-label") === "Close listing"'), 'listing dialog initial focus');
    assert.ok(await accessibleNode('dialog', 'Add to My Week'));
    assert.equal(await evaluate(`(() => {
      const dialog = document.querySelector("dialog[open]");
      const cost = [...dialog.querySelectorAll("input")].find(input => input.labels[0]?.textContent.includes("Cost ($)"));
      const help = document.getElementById(cost.getAttribute("aria-describedby"));
      const localSave = [...dialog.querySelectorAll("button")].find(button => button.textContent.includes("Add to this browser"));
      return cost.value === "" && help.textContent.includes("JPY") && localSave.disabled;
    })()`), true);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog[open] select, dialog[open] input')]
      .map(field => field.labels[0]?.textContent.trim())`), ['Date', 'Start time', 'Cost ($)', 'Duration (minutes)']);
    await evaluate(`${addListing}.focus()`);
    assert.equal(await evaluate('document.querySelector("dialog[open]").contains(document.activeElement)'), true);
    await press('Escape', 'Escape', 27);
    await until(() => evaluate(`!document.querySelector("dialog") && document.activeElement === ${addListing}`),
      'Escape closes listing dialog and restores listing focus');
    async function saveCatalogListing() {
      await clickWhenEnabled(addListing);
      await clickButton('Save listed event to synced planner');
      await until(() => evaluate('![...document.querySelectorAll("h3")].some(node => node.textContent === "Add to My Week")'),
        'synced catalog modal closed');
    }
    const savedListing = fixture.savedListing;
    const listingDay = savedListing.startDateTime.slice(0, 10);
    await saveCatalogListing();
    const queuedListing = await until(async () => (await queue()).find(entry => entry.catalogEventId === savedListing.id),
      'catalog listing retained in account queue');
    assert.equal(queuedListing.subject, accountIds[0]);
    assert.equal(queuedListing.startsAt, savedListing.startDateTime);
    assert.equal(queuedListing.endsAt, savedListing.endDateTime);
    assert.deepEqual(await fixture.verify(savedListing.title, listingDay), []);
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await openPlannerAs(0);
    await until(async () => !(await queue()).some(entry => entry.operationId === queuedListing.operationId),
      'queued catalog listing replayed');
    await openSaved('Synthetic art itinerary saved far away');
    await saveCatalogListing();
    const [catalogSlot, extraSlot] = await fixture.verify(savedListing.title, listingDay);
    assert.equal(extraSlot, undefined);
    assert.equal(catalogSlot.catalogEventId, savedListing.id);
    assert.equal(catalogSlot.startsAt, savedListing.startDateTime);
    assert.equal(catalogSlot.endsAt, savedListing.endDateTime);
    assert.equal(catalogSlot.budget, null);
    assert.equal(catalogSlot.operationId, queuedListing.operationId);
    const beforeLocalSave = (await evaluate(browserState)).accounts[accountIds[0]];
    await clickWhenEnabled(addListing);
    await until(() => evaluate('Boolean(document.querySelector("dialog[open]"))'), 'browser-only listing dialog opened');
    await evaluate(`(() => {
      const modal = document.querySelector("dialog[open]");
      const date = modal.querySelector("select");
      date.value = date.options[date.options.length - 1].value;
      date.dispatchEvent(new Event("change", { bubbles: true }));
      for (const [selector, value] of [['input[type="time"]', "06:00"], ['input[type="number"]', "17.25"]]) {
        const field = modal.querySelector(selector);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }
    })()`);
    await clickButton('Add to this browser');
    await until(() => evaluate('!document.querySelector("dialog")'), 'browser-only listing saved');
    const afterLocalSave = (await evaluate(browserState)).accounts[accountIds[0]];
    const localListing = afterLocalSave.activities.find(activity => activity.originalEventId === savedListing.id);
    assert.equal(localListing.cost, 17.25);
    assert.equal(localListing.expenseId, undefined);
    assert.deepEqual(afterLocalSave.expenses, beforeLocalSave.expenses);
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots*'] });
    const removeSaved = 'document.querySelector(\'button[aria-label="Remove Synthetic art itinerary saved far away from saved events"]\')';
    await until(() => evaluate(`Boolean(${removeSaved})`), 'accessible remove action');
    if (initialTheme !== 'dark') await toggleTheme('dark');
    await clickWhenEnabled(removeSaved);
    const savedNotice = '[...document.querySelectorAll("[role=status]")].find(node => node.textContent.includes("removed from saved"))';
    await until(() => evaluate(`Boolean(${savedNotice})`), 'saved-event removal announced');
    assert.ok(await accessibleNode('button', 'Dismiss notification'));
    assert.equal(await evaluate(`getComputedStyle((${savedNotice}).parentElement).backgroundColor ===
      getComputedStyle(document.querySelector(".card")).backgroundColor`), true);
    await evaluate(`(${savedNotice}).parentElement.querySelector('button[aria-label="Dismiss notification"]').click()`);
    await until(() => evaluate(`!(${savedNotice})`), 'notification dismissed');
    if (initialTheme !== 'dark') await toggleTheme(initialTheme);
    await until(() => evaluate('document.body.textContent.includes("No saved events yet")'), 'last saved event removed');
    assert.deepEqual((await evaluate(browserState)).accounts[accountIds[0]].savedEventIds, []);
    await openSaved('No saved events yet');
    await openPlannerAs(0);
    console.log('Verified Chromium saved-event lookup beyond discovery limits and persisted removal.');
    await evaluate(`(() => {
      const name = "escapade-v2-auth-storage";
      const envelope = JSON.parse(localStorage.getItem(name));
      const account = envelope.state.accounts[${JSON.stringify(accountIds[0])}];
      account.userProfile.name = "ArchiveOwner Fixture";
      const today = new Date();
      const later = new Date(today);
      later.setDate(later.getDate() + 14);
      account.activities.push(...[
        ["archive-this-week", "Synthetic activity to archive", today],
        ["keep-later-week", "Synthetic activity to retain", later],
      ].map(([id, title, date]) => ({
        id, title, category: "Events", date: date.toLocaleDateString("en-CA"), startTime: "07:00",
        durationMinutes: 30, cost: 0, completed: false,
      })));
      const previousWeek = new Date(today);
      previousWeek.setDate(previousWeek.getDate() - 7);
      account.expenses = [
        { id: "keep-planner-expense", amount: 12.34, category: "Events",
          description: "Synthetic retained expense", date: today.toISOString() },
        { id: "keep-previous-expense", amount: 123.45, category: "Events",
          description: "Synthetic previous-week expense", date: previousWeek.toISOString() },
      ];
      account.journalEntries.push({ id: "keep-planner-journal", text: "Keep this entry after archiving",
        mood: "Neutral", tags: [], date: today.toISOString() });
      localStorage.setItem(name, JSON.stringify(envelope));
    })()`);
    await openPlannerAs(0);
    await evaluate(`window.confirm = message => {
      window.weekArchivePrompt = message;
      return true;
    }`);
    await clickButton('Complete Week');
    await until(() => evaluate('document.body.textContent.includes("Week archived to history.")'), 'week archive confirmed');
    assert.match(await evaluate('window.weekArchivePrompt'), /Expenses and journal entries stay in place/);
    const afterArchive = (await evaluate(browserState)).accounts[accountIds[0]];
    assert.ok(afterArchive.history[0].archivedActivities.some(activity => activity.id === 'archive-this-week'));
    assert.ok(!afterArchive.activities.some(activity => activity.id === 'archive-this-week'));
    assert.ok(afterArchive.activities.some(activity => activity.id === 'keep-later-week'));
    assert.ok(afterArchive.expenses.some(expense => expense.id === 'keep-planner-expense'));
    assert.ok(afterArchive.journalEntries.some(entry => entry.id === 'keep-planner-journal'));
    await send('Page.navigate', { url: origin + '/insights' });
    await until(() => evaluate('location.pathname === "/insights" && document.body?.textContent.includes("Mission History")'),
      'browser week history shown in Insights');
    const archivedDetails = '[...document.querySelectorAll("details")].find(item => item.querySelector("summary")?.textContent === "Archived activities")';
    await evaluate(`(${archivedDetails}).querySelector("summary").click()`);
    assert.equal(await evaluate(`(${archivedDetails}).open &&
      (${archivedDetails}).innerText.includes("Synthetic activity to archive")`), true);
    console.log('Verified Chromium selected-week archive, retained records and Insights history.');
    await send('Page.navigate', { url: origin + '/budget' });
    await until(() => evaluate(`(() => {
      const weekly = [...document.querySelectorAll("h2")].find(node => node.textContent === "Browser budget this week")?.closest(".card");
      return weekly?.textContent.includes("$12.34") && !weekly.textContent.includes("$135.79") &&
        document.body.textContent.includes("Synthetic previous-week expense");
    })()`), 'current browser budget excludes historical transactions while retaining their history');
    await send('Page.navigate', { url: origin + '/' });
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    const dashboardSynced = 'document.querySelector(\'section[aria-label="Synced activities this week"]\')';
    const dashboardTitle = 'Synthetic owner-only upcoming activity';
    const candidate = await evaluate(`(async () => {
      const firstDay = Number(localStorage.getItem("escapade-planner-week-start") ?? 1);
      const end = new Date();
      end.setHours(0, 0, 0, 0);
      end.setDate(end.getDate() + 7 - (end.getDay() - firstDay + 7) % 7);
      const from = new Date();
      const query = new URLSearchParams({ from: from.toISOString(), to: end.toISOString() });
      const { slots } = await fetch("/api/v1/planner/slots?" + query).then(response => response.json());
      let start = +from + 120_000;
      for (const slot of slots) {
        if (Date.parse(slot.startsAt) >= start + 30_000) break;
        start = Math.max(start, Date.parse(slot.endsAt));
      }
      return start + 30_000 <= +end ? new Date(start).toISOString() : null;
    })()`);
    assert.ok(candidate, 'dashboard fixture has a free interval this week');
    await fixture.createSlot({ operationId: crypto.randomUUID(), title: dashboardTitle, startsAt: candidate,
      endsAt: new Date(Date.parse(candidate) + 30_000).toISOString(), timeZone: 'UTC' });
    await send('Page.reload');
    await until(() => evaluate('document.querySelector("h1")?.textContent.includes("ArchiveOwner")'), 'first account dashboard profile');
    await until(() => evaluate(`${dashboardSynced}?.textContent.includes(${JSON.stringify(dashboardTitle)})`),
      'owner dashboard shows the synced activity');
    const activeDashboardBudgets = 'document.querySelector(\'section[aria-label="Active synced budgets"]\')';
    await until(() => evaluate(`${activeDashboardBudgets}?.textContent.includes("¥1,100 remaining of ¥1,250")`),
      'owner dashboard shows the exact JPY remainder');
    const recentDashboardGoals = 'document.querySelector(\'section[aria-label="Recent synced goals"]\')';
    await until(() => evaluate(`${recentDashboardGoals}?.textContent.includes("One synced completion") &&
      ${recentDashboardGoals}.textContent.includes("1 / 1 check-ins") &&
      ${recentDashboardGoals}.textContent.includes("Completed")`), 'dashboard shows derived goal progress');


    await send('Page.navigate', { url: origin + '/journal' });
    await until(() => evaluate('document.body?.textContent.includes("Keep this entry after archiving")'), 'owner can read private journal entry');
    await openPlannerAs(1);
    await send('Page.navigate', { url: origin + '/' });
    await until(() => evaluate('document.body?.textContent.includes("Weekly Budget")'), 'second account dashboard loaded');
    assert.equal(await evaluate('document.querySelector("h1").textContent.includes("ArchiveOwner")'), false);
    await until(() => evaluate(`Boolean(${dashboardSynced}?.querySelector("ul")) ||
      ${dashboardSynced}?.textContent.includes("No remaining synced activities this week.")`), 'second account synced schedule resolved');
    assert.equal(await evaluate(`${dashboardSynced}.textContent.includes(${JSON.stringify(dashboardTitle)})`), false);
    await until(() => evaluate(`${activeDashboardBudgets}?.textContent.includes("$100.00 remaining of $100.00")`),
      'second dashboard shows its own exact budget');
    assert.equal(await evaluate(`${activeDashboardBudgets}.textContent.includes("JPY")`), false);
    await until(() => evaluate(`${recentDashboardGoals}?.textContent.includes("No synced goals yet.")`),
      'second dashboard does not show the first account goal');
    assert.equal(await evaluate('document.body.textContent.includes("Synthetic activity to retain")'), false);
    await send('Page.navigate', { url: origin + '/journal' });
    await until(() => evaluate('document.querySelector("h1")?.textContent === "Journal"'), 'second account journal loaded');
    assert.equal(await evaluate('document.body.textContent.includes("Keep this entry after archiving")'), false);
    await send('Page.navigate', { url: origin + '/budget' });
    await until(() => evaluate('document.body?.textContent.includes("Browser budget this week")'), 'second account browser budget loaded');
    assert.equal(await evaluate('document.body.textContent.includes("Synthetic previous-week expense")'), false);
    await send('Page.navigate', { url: origin + '/insights' });
    await until(() => evaluate('document.querySelector("h1")?.textContent === "Insights"'), 'second account insights loaded');
    assert.equal(await evaluate('document.body.textContent.includes("Mission History")'), false);
    await send('Page.navigate', { url: origin + '/ai' });
    await until(() => evaluate('document.querySelector("h1")?.textContent === "AI Planner"'), 'second account AI planner loaded');
    assert.equal(await evaluate('document.body.textContent.includes("0 activities")'), true);
    await openPlannerAs(0);
    await send('Page.navigate', { url: origin + '/ai' });
    await until(() => evaluate('document.querySelector("h1")?.textContent === "AI Planner"'), 'owner AI planner loaded');
    await evaluate(`(() => {
      const send = window.fetch.bind(window);
      window.aiPlanningInput = null;
      window.aiCatalogFetches = 0;
      window.aiLocalModelChoices = [];
      window.fetch = (url, options) => {
        if (String(url).startsWith("/api/events?")) window.aiCatalogFetches++;
        if (url === "/api/ai/plan-weekend" && options?.method === "POST") {
          const input = JSON.parse(options.body);
          window.aiLocalModelChoices.push(input.useLocalModel);
          window.aiPlanningInput = {
            occupiedCount: input.occupied.length,
            intervalFields: Object.keys(input.occupied[0] ?? {}).sort(),
            includesActivityDetails: Object.hasOwn(input, "currentActivities"),
            includesCatalog: Object.hasOwn(input, "nearbyEvents"),
            ownerBound: options.headers["X-Escapade-Subject"] === ${JSON.stringify(accountIds[0])},
          };
        }
        return send(url, options);
      };
    })()`);
    await clickButton('Plan my perfect Saturday with $50');
    await until(() => evaluate('Boolean(window.aiPlanningInput)'), 'AI receives minimized planning context');
    const aiPlanningInput = await evaluate('window.aiPlanningInput');
    assert.ok(aiPlanningInput.occupiedCount > 0);
    assert.deepEqual(aiPlanningInput.intervalFields, ['endsAt', 'startsAt']);
    assert.equal(aiPlanningInput.includesActivityDetails, false);
    assert.equal(aiPlanningInput.includesCatalog, false);
    assert.equal(aiPlanningInput.ownerBound, true);
    assert.equal(await evaluate('window.aiCatalogFetches'), 0);
    const consent = '[...document.querySelectorAll("label")].find(label => label.textContent.includes("Use the server’s local model"))?.querySelector("input")';
    await until(() => evaluate(`(${consent})?.disabled === false`), 'local-model consent is available after the draft');
    assert.equal(await evaluate(`(${consent}).checked`), false);
    await evaluate(`(${consent}).click()`);
    assert.equal(await evaluate(`(${consent}).checked`), true);
    for (const message of ['Hello from the opted-in browser fixture', 'Hello from the next browser message']) {
      await evaluate('document.querySelector(\'input[placeholder^="Ask me to plan"]\').focus()');
      await send('Input.insertText', { text: message });
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await until(() => evaluate(`(${consent})?.disabled === false && document.body.textContent.includes(${JSON.stringify(message)})`),
        'planner message sent and consent control ready');
      assert.equal(await evaluate(`(${consent}).checked`), false);
    }
    assert.deepEqual(await evaluate('window.aiLocalModelChoices'), [false, true, false]);
    const storedHas = text => `Object.values(localStorage).some(value => value.includes(${JSON.stringify(text)}))`;
    const plannerSays = async (message, reply) => {
      await evaluate('document.querySelector(\'input[aria-label="Planner message"]\').focus()');
      await send('Input.insertText', { text: message });
      await press('Enter', 'Enter', 13);
      await until(() => evaluate(`[...document.querySelectorAll('p')].some(node => node.textContent.startsWith(${JSON.stringify(reply)}))`), message);
    };
    const undoLatest = () => until(() => evaluate(`(() => {
      const button = [...document.querySelectorAll('button')].filter(node => node.textContent === 'Undo').at(-1);
      button?.click();
      return Boolean(button);
    })()`), 'undo');
    await plannerSays('set my budget to 200', 'Budget is set to $200.00 a week.');
    await until(() => evaluate(storedHas('"weeklySavingsGoal":200')), 'budget saved');
    await plannerSays('Add $13 for fuel as spending in my budget', 'Added $13.00 for Fuel (Traveling) to today');
    await until(() => evaluate(storedHas('"description":"Fuel"')), 'spending saved');
    await undoLatest();
    await until(async () => !(await evaluate(storedHas('"description":"Fuel"'))), 'undo removes the spending');
    await plannerSays('switch to dark mode', 'Dark mode is on.');
    await until(() => evaluate('document.documentElement.dataset.theme === "dark"'), 'theme changed');
    await undoLatest();
    await plannerSays('what can you do?', 'I can answer questions and make changes for you.');
    assert.deepEqual(await evaluate('window.aiLocalModelChoices'), [false, true, false], 'spending requests stay in the browser');

    const venueTitle = 'Synthetic private venue from Chromium';
    const privateActivities = 'document.querySelector(\'section[aria-label="Private activities"]\')';
    async function openPrivateActivities(index) {
      await openPlannerAs(index);
      await send('Page.navigate', { url: origin + '/discover' });
      await until(() => evaluate(`(${privateActivities})?.querySelector('form button[type="submit"]')?.disabled === false`),
        'private activities loaded for account ' + index);
    }
    async function fillPrivateActivity(name, value) {
      await evaluate(`(${privateActivities}).querySelector('input[name="${name}"]').focus()`);
      await send('Input.insertText', { text: value });
    }
    await openPrivateActivities(0);
    await fillPrivateActivity('title', venueTitle);
    await fillPrivateActivity('latitude', '0');
    await evaluate(`(${privateActivities}).querySelector('fieldset input[name="category"]').focus()`);
    await send('Input.insertText', { text: 'Travel fixture' });
    await clickButton('Save activity');
    await until(() => evaluate(`(${privateActivities})?.textContent.includes("Enter both venue coordinates or leave both blank.")`),
      'private venue form requires both coordinates');
    await fillPrivateActivity('longitude', '-83.0458');
    await clickButton('Save activity');
    await until(() => evaluate(`(${privateActivities})?.querySelector("ul")?.textContent.includes(${JSON.stringify(venueTitle)})`),
      'saved private venue appears in the owner list');
    const storedVenue = await evaluate(`fetch("/api/v1/activities?" + new URLSearchParams({ q: ${JSON.stringify(venueTitle)} }))
      .then(response => response.json()).then(page => page.activities[0])`);
    assert.equal(storedVenue.lat, 0);
    assert.equal(storedVenue.lng, -83.0458);
    await openPrivateActivities(1);
    assert.equal(await evaluate(`(${privateActivities}).querySelector("ul").textContent.includes(${JSON.stringify(venueTitle)})`), false);
    await openPlannerAs(0);
    console.log('Verified Chromium private venue creation and account isolation.');

    const manualVenueTitle = 'Synthetic offline manual venue';
    const manualVenueDay = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
    await evaluate(field('Title') + '.focus()');
    await send('Input.insertText', { text: manualVenueTitle });
    for (const [label, value] of [['Date', manualVenueDay], ['Private venue latitude (optional)', '0'],
      ['Private venue longitude (optional)', '-83.0458']]) {
      await evaluate(`(() => {
        const input = ${field(label)};
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
    }
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/slots'] });
    await clickButton('Save synced activity');
    const pendingVenue = await until(async () => (await queue()).find(entry => entry.title === manualVenueTitle),
      'manual venue stored in offline queue');
    assert.deepEqual([pendingVenue.lat, pendingVenue.lng], [0, -83.0458]);
    assert.deepEqual(await fixture.verify(manualVenueTitle, manualVenueDay), []);
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await openPlannerAs(0);
    const syncedVenue = await until(async () => (await fixture.verify(manualVenueTitle, manualVenueDay))[0],
      'manual venue synced from offline queue');
    assert.deepEqual([syncedVenue.lat, syncedVenue.lng], [0, -83.0458]);
    await until(async () => !(await queue()).some(entry => entry.operationId === pendingVenue.operationId),
      'manual venue queue cleared after sync');
    console.log('Verified Chromium manual venue entry and offline replay.');

    const travelMode = 'document.querySelector(\'section[aria-label="Synced interests"] select\')';
    await until(() => evaluate(`(${travelMode})?.value === "standard"`), 'default travel estimate loaded');
    async function saveTravelMode(mode) {
      await evaluate(`(() => {
        const select = ${travelMode};
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(mode)});
        select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await clickButton('Save preferences');
      await until(() => evaluate('document.body.textContent.includes("Synced preferences saved.")'), 'travel estimate saved');
    }
    await saveTravelMode('bicycle');
    await openPlannerAs(0);
    await until(() => evaluate(`(${travelMode})?.value === "bicycle"`), 'cycling preference persists after navigation');
    await saveTravelMode('standard');
    // Chromium only runs injected scripts while the Page domain is enabled.
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const original = window.fetch;
      window.availabilityFetchAudit = [];
      window.fetch = function(input, init) {
        if (!String(input).includes('/api/v1/planner/availability')) return original.call(this, input, init);
        const entry = { url: String(input), method: init?.method ?? 'GET', hasSignal: Boolean(init?.signal),
          abortedAtStart: init?.signal?.aborted ?? null, startedAt: Date.now() };
        window.availabilityFetchAudit.push(entry);
        return original.call(this, input, init).then(response => {
          entry.status = response.status;
          entry.resolvedAt = Date.now();
          return response;
        }, error => {
          entry.error = String(error);
          entry.rejectedAt = Date.now();
          throw error;
        });
      };
    })()` });
    await openPlannerAs(0);

    const weeklyAvailability = `document.querySelector('section[aria-label="Synced availability"]')`;
    const availabilityZone = `${weeklyAvailability}.querySelector('input[maxlength="80"]')`;
    const availabilityProbe = await evaluate(`fetch("/api/v1/planner/availability", {
      cache: "no-store", headers: { "X-Escapade-Subject": ${JSON.stringify(fixture.users[0].id)} },
    }).then(async response => ({ status: response.status, body: await response.json() }))`);
    assert.equal(availabilityProbe.status, 200, JSON.stringify(availabilityProbe));
    const availabilityView = await evaluate(`({
      path: location.pathname,
      sections: [...document.querySelectorAll("section[aria-label]")].map(section => section.getAttribute("aria-label")),
      tail: document.body.innerText.slice(-1200),
    })`);
    assert.ok(availabilityView.sections.includes("Synced availability"), JSON.stringify(availabilityView));
    let availabilityComponentFetch;
    try {
      availabilityComponentFetch = await until(async () => evaluate(
        'window.availabilityFetchAudit.find(entry => entry.method === "GET" && entry.hasSignal && entry.status === 200)'),
      'availability component request completed');
    } catch (cause) {
      throw new Error((cause instanceof Error ? cause.message : String(cause)) + '; observed requests: ' +
        JSON.stringify(await evaluate('window.availabilityFetchAudit')));
    }
    assert.equal(availabilityComponentFetch.abortedAtStart, false);
    await until(() => evaluate(`Boolean(${availabilityZone}) || Boolean(${weeklyAvailability}?.querySelector("[role=alert]"))`),
      'availability form or error shown');
    assert.ok(await evaluate(`Boolean(${availabilityZone})`),
      await evaluate(`${weeklyAvailability}?.textContent`));
    const readAvailabilityState = `fetch("/api/v1/planner/availability", {
      headers: { "X-Escapade-Subject": ${JSON.stringify(fixture.users[0].id)} },
    }).then(response => response.json())`;
    let priorAvailability = await evaluate(readAvailabilityState);
    async function replaceAvailabilityFromAnotherTab(state, timeZone) {
      return evaluate(`fetch("/api/v1/planner/availability", {
        method: "PUT", headers: {
          "Content-Type": "application/json", "X-Escapade-Subject": ${JSON.stringify(fixture.users[0].id)},
        },
        body: ${JSON.stringify(JSON.stringify({ ...state.availability, timeZone, expectedRevision: state.revision }))},
      }).then(response => response.status)`);
    }
    await evaluate(`${availabilityZone}.focus(); ${availabilityZone}.select()`);
    await send('Input.insertText', { text: 'Europe/Paris' });
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/availability'] });
    await clickButton('Save availability');
    await until(() => evaluate(`${weeklyAvailability}.textContent.includes("Availability is saved on this device and will sync when online.")`),
      'availability draft retained when its endpoint is offline');
    const queuedAvailability = await until(async () => (await queue()).find(entry => entry.kind === 'availability'),
      'versioned availability queued');
    assert.equal(queuedAvailability.version, 1);
    assert.equal(queuedAvailability.subject, fixture.users[0].id);
    assert.equal(queuedAvailability.expectedRevision, priorAvailability.revision);
    assert.equal(queuedAvailability.availability.timeZone, 'Europe/Paris');
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await evaluate('window.dispatchEvent(new Event("online"))');
    await until(async () => !(await queue()).some(entry => entry.kind === 'availability'), 'availability replay clears its queue');
    priorAvailability = await evaluate(readAvailabilityState);
    assert.equal(priorAvailability.availability.timeZone, 'Europe/Paris');
    assert.ok(priorAvailability.revision > queuedAvailability.expectedRevision);

    await evaluate(`${availabilityZone}.focus(); ${availabilityZone}.select()`);
    await send('Input.insertText', { text: 'Asia/Tokyo' });
    assert.equal(await replaceAvailabilityFromAnotherTab(priorAvailability, 'America/New_York'), 200);
    await clickButton('Save availability');
    await until(() => evaluate(`${weeklyAvailability}.textContent.includes("Availability changed in another session.")`),
      'stale availability save declined');
    assert.equal(await evaluate(`${availabilityZone}.value`), 'Asia/Tokyo');
    assert.equal((await evaluate(readAvailabilityState)).availability.timeZone, 'America/New_York');
    await clickButton('Replace draft with saved availability');
    await until(() => evaluate(`${availabilityZone}.value === "America/New_York"`), 'latest availability loaded explicitly');
    assert.equal(await replaceAvailabilityFromAnotherTab(await evaluate(readAvailabilityState), priorAvailability.availability.timeZone), 200);

    const syncedPreferences = `document.querySelector('section[aria-label="Synced interests"]')`;
    const preferenceAreas = `${syncedPreferences}.querySelectorAll('textarea')`;
    const preferenceMode = `${syncedPreferences}.querySelector('select')`;
    const readPreferenceState = `fetch("/api/v1/planner/preferences", {
      headers: { "X-Escapade-Subject": ${JSON.stringify(fixture.users[0].id)} },
    }).then(response => response.json())`;
    const originalPreferences = await evaluate(readPreferenceState);
    async function setPreferenceField(index, value) {
      await evaluate(`(() => {
        const input = ${preferenceAreas}[${index}];
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
    }
    async function setPreferenceMode(value) {
      await evaluate(`(() => {
        const select = ${preferenceMode};
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(value)});
        select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
    }
    await send('Network.setBlockedURLs', { urls: ['https://*', origin + '/api/v1/planner/preferences'] });
    await setPreferenceField(0, 'Jazz\nHiking');
    await setPreferenceField(1, 'Calm');
    await setPreferenceMode('walk');
    await clickButton('Save preferences');
    await until(() => evaluate(`${syncedPreferences}.textContent.includes("Preferences are saved on this device and will sync when online.")`),
      'preferences draft retained when its endpoint is offline');
    const queuedPreferences = await until(async () => (await queue()).find(entry => entry.kind === 'preferences'),
      'versioned preferences queued');
    assert.equal(queuedPreferences.version, 1);
    assert.equal(queuedPreferences.subject, fixture.users[0].id);
    assert.equal(queuedPreferences.expectedRevision, originalPreferences.revision);
    assert.deepEqual(queuedPreferences.preferences, { interests: ['Jazz', 'Hiking'], vibes: ['Calm'], travelMode: 'walk' });
    await send('Network.setBlockedURLs', { urls: ['https://*'] });
    await evaluate('window.dispatchEvent(new Event("online"))');
    await until(async () => !(await queue()).some(entry => entry.kind === 'preferences'), 'preferences replay clears its queue');
    let savedPreferences = await evaluate(readPreferenceState);
    assert.deepEqual(savedPreferences.preferences, queuedPreferences.preferences);
    assert.ok(savedPreferences.revision > queuedPreferences.expectedRevision);

    const preferenceDraft = { interests: ['Theatre'], vibes: ['Relaxed'], travelMode: 'walk' };
    await setPreferenceField(0, preferenceDraft.interests.join('\n'));
    await setPreferenceField(1, preferenceDraft.vibes.join('\n'));
    await setPreferenceMode(preferenceDraft.travelMode);
    const competingPreferences = { interests: ['Painting'], vibes: ['Quiet'], travelMode: 'bicycle' };
    const competingPreferenceStatus = await evaluate(`fetch("/api/v1/planner/preferences", {
      method: "PUT", headers: { "Content-Type": "application/json", "X-Escapade-Subject": ${JSON.stringify(fixture.users[0].id)} },
      body: ${JSON.stringify(JSON.stringify({ ...competingPreferences, expectedRevision: savedPreferences.revision }))},
    }).then(response => response.status)`);
    assert.equal(competingPreferenceStatus, 200);
    await clickButton('Save preferences');
    await until(() => evaluate(`${syncedPreferences}.textContent.includes("Preferences changed in another session.")`),
      'stale preferences save preserved for review');
    assert.equal(await evaluate(`${preferenceAreas}[0].value`), preferenceDraft.interests.join('\n'));
    await clickButton('Replace draft with saved preferences');
    await until(() => evaluate(`${preferenceAreas}[0].value === "Painting"`), 'latest preferences loaded explicitly');
    savedPreferences = await evaluate(readPreferenceState);
    const preferencesToRestore = originalPreferences.preferences ?? { interests: [], vibes: [], travelMode: 'standard' };
    const restoredPreferenceStatus = await evaluate(`fetch("/api/v1/planner/preferences", {
      method: "PUT", headers: { "Content-Type": "application/json", "X-Escapade-Subject": ${JSON.stringify(fixture.users[0].id)} },
      body: ${JSON.stringify(JSON.stringify({ ...preferencesToRestore, expectedRevision: savedPreferences.revision }))},
    }).then(response => response.status)`);
    assert.equal(restoredPreferenceStatus, 200);


    const savingsTitle = 'Synthetic savings goal';
    assert.equal(await evaluate(`fetch("/api/goals", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: ${JSON.stringify(savingsTitle)}, category: "budget", type: "short_term", targetValue: 10, unit: "dollars" }),
    }).then(response => response.status)`), 201);
    await send('Page.navigate', { url: origin + '/goals' });
    const savingsCard = `[...document.querySelectorAll("section[aria-label]")].find(node => node.getAttribute("aria-label") === ${JSON.stringify(savingsTitle)})`;
    await until(() => evaluate(`(${savingsCard})?.textContent.includes("0 / 10 dollars")`),
      'recorded spending does not count as savings progress');
    assert.equal(await evaluate(`(${savingsCard}).textContent.includes("0%")`), true);

    await send('Page.navigate', { url: origin + '/budget' });
    const editBrowserBudget = `document.querySelector('button[aria-label="Edit browser weekly budget"]')`;
    await until(() => evaluate(`Boolean(${editBrowserBudget})`), 'browser budget edit available');
    const readBrowserAccount = async () => (await evaluate(browserState)).accounts[accountIds[0]];
    const priorBrowserBudget = (await readBrowserAccount()).weeklySavingsGoal;
    await clickWhenEnabled(editBrowserBudget);
    const budgetInput = `document.querySelector('input[aria-label="Browser weekly budget in USD"]')`;
    async function enterAmount(field, text) {
      await evaluate(`${field}.focus(); ${field}.select()`);
      await send('Input.insertText', { text });
    }
    await enterAmount(budgetInput, '1e2');
    const saveBrowserBudget = `document.querySelector('button[aria-label="Save browser weekly budget"]')`;
    await clickWhenEnabled(saveBrowserBudget);
    await until(() => evaluate('document.body.textContent.includes("Enter a nonnegative USD amount in dollars and cents.")'),
      'exponent budget rejected');
    assert.equal((await readBrowserAccount()).weeklySavingsGoal, priorBrowserBudget);
    await enterAmount(budgetInput, '123.45');
    await clickWhenEnabled(saveBrowserBudget);
    await until(async () => (await readBrowserAccount()).weeklySavingsGoal === 123.45, 'exact browser budget saved');
    await clickButton('Add Expense');
    const expenseDialog = `document.querySelector('[aria-labelledby="browser-expense-heading"]')`;
    const expenseInput = `${expenseDialog}.querySelector('input[aria-label="Browser expense amount in USD"]')`;
    const saveExpense = `${expenseDialog}.querySelector('button + button').click()`;
    const priorExpenseCount = (await readBrowserAccount()).expenses.length;
    await enterAmount(expenseInput, '1.005');
    await evaluate(saveExpense);
    await until(() => evaluate(`${expenseDialog}.textContent.includes("Enter a positive USD amount in dollars and cents.")`),
      'sub-cent browser expense rejected');
    assert.equal((await readBrowserAccount()).expenses.length, priorExpenseCount);
    await enterAmount(expenseInput, '12.34');
    await evaluate(saveExpense);
    await until(async () => {
      const expenses = (await readBrowserAccount()).expenses;
      return expenses.length === priorExpenseCount + 1 && expenses.at(-1).amount === 12.34;
    }, 'exact browser expense saved');
    await send('Page.navigate', { url: origin + '/budget' });
    await until(() => evaluate(`${editBrowserBudget}?.textContent.includes("$123.45") && !${expenseDialog}`),
      'browser budget persisted after navigation');



    const priorActivityCount = (await readBrowserAccount()).activities.length;
    await evaluate(`(() => {
      const name = "escapade-v2-auth-storage";
      const envelope = JSON.parse(localStorage.getItem(name));
      const ids = ${JSON.stringify(accountIds)};
      const emails = ${JSON.stringify(emails)};
      envelope.state.legacyAccounts = Object.fromEntries(emails.map((email, index) => [email, envelope.state.accounts[ids[index]]]));
      envelope.state.legacyAccounts[emails[0]].userProfile.password = "synthetic-legacy-credential";
      envelope.state.accounts[ids[0]].activities.push(...Array.from({ length: 1001 }, (_, index) => ({
        id: "large-local-activity-" + index, title: "Synthetic large local activity", category: "Events",
        date: "2020-01-06", startTime: "07:00", durationMinutes: 30, cost: 0, completed: false,
      })));
      localStorage.setItem(name, JSON.stringify(envelope));
    })()`);
    await send('Network.setBlockedURLs', { urls: [
      'https://*', origin + '/api/v1/planner/slots*', origin + '/api/v1/planner/availability', origin + '/api/v1/planner/preferences',
    ] });
    await seedPending([discarded[0], queuedAvailabilityExport, queuedPreferencesExport]);
    await openPlannerAs(0);
    await clickButton('Download data stored in this browser');
    const browserFile = await until(() => readFile(join(profile, 'escapade-browser-data.json'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    }), 'browser archive downloaded');
    const browserArchive = JSON.parse(browserFile);
    assert.equal(browserArchive.local.profile.email, emails[0]);
    assert.equal(browserArchive.local.activities.length, priorActivityCount + 1001);
    assert.equal(browserArchive.local.activities.at(-1).id, 'large-local-activity-1000');
    const exportedWeek = browserArchive.local.history.find(entry => entry.archivedActivities?.some(activity => activity.id === 'archive-this-week'));
    assert.ok(exportedWeek, 'browser export preserves selected-week activity details');
    assert.match(exportedWeek.weekStartDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(exportedWeek.totalSpent, 12.34);
    assert.ok(browserArchive.local.activities.some(activity => activity.id === 'keep-later-week'));
    assert.ok(!browserArchive.local.activities.some(activity => activity.id === 'archive-this-week'));
    assert.ok(browserArchive.local.expenses.some(expense => expense.id === 'keep-previous-expense'));
    assert.ok(browserArchive.local.journalEntries.some(entry => entry.id === 'keep-planner-journal'));
    assert.deepEqual(browserArchive.legacy.map(record => record.profile.email), [emails[0]]);
    assert.deepEqual(browserArchive.pendingChanges.map(row => row.operationId).sort(),
      [discarded[0].operationId, queuedAvailabilityExport.operationId, queuedPreferencesExport.operationId,
        queuedGoalProgressExport.operationId].sort());
    assert.ok(browserArchive.pendingChanges.every(row => !('subject' in row)));
    assert.doesNotMatch(browserFile, /synthetic-legacy-credential/);
    assert.ok(!browserFile.includes(emails[1]));
    await clickButton('Clear this browser’s local profile and history');
    await clickButton('Keep local data');
    assert.ok((await evaluate(browserState)).accounts[accountIds[0]]);
    await clickButton('Clear this browser’s local profile and history');
    await clickButton('Confirm clear local data');
    await until(() => evaluate(`${privacy}.textContent.includes("Your local profile, planner history, and queued changes were cleared")`), 'local data cleared');
    const queueAfterLocalClear = await queue();
    assert.ok(!queueAfterLocalClear.some(row => row.subject === accountIds[0]), 'local clear removes only the owner’s queued changes');
    assert.ok(queueAfterLocalClear.some(row => row.subject === accountIds[1]), 'local clear preserves the other account’s queue');
    const stored = await evaluate(browserState);
    assert.equal(stored.accounts[accountIds[0]], undefined);
    assert.equal(stored.legacyAccounts[emails[0]], undefined);
    assert.ok(stored.accounts[accountIds[1]]);
    assert.ok(stored.legacyAccounts[emails[1]]);
    console.log('Verified Chromium owner-only cleanup of current and legacy browser profiles.');
    console.log('Verified Chromium expense settlement, reload persistence, synced goal progress and second-account isolation.');
    console.log('Verified Chromium offline planner and goal replay, account isolation, keyboard week navigation, and reflection recovery.');
  } finally {
    socket?.close();
    if (browser.pid && browser.exitCode === null && browser.signalCode === null) {
      browser.kill();
      await once(browser, 'exit');
    }
  }
}
