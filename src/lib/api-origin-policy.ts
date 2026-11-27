const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export function allowsApiRequestOrigin(request: Pick<Request, "method" | "headers">, origin: string) {
  if (safeMethods.has(request.method)) return true;
  const site = request.headers.get("Sec-Fetch-Site");
  if (site !== null && site !== "same-origin") return false;
  const supplied = request.headers.get("Origin");
  return supplied === null ? site === null : supplied === origin;
}
