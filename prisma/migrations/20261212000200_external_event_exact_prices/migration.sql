DO $migration$
DECLARE
  supported_currencies text[] := ARRAY[
    'AED','AFN','ALL','AMD','ANG','AOA','ARS','AUD','AWG','AZN','BAM','BBD','BDT','BGN','BHD','BIF',
    'BMD','BND','BOB','BRL','BSD','BTN','BWP','BYN','BZD','CAD','CDF','CHF','CLP','CNY','COP','CRC',
    'CUC','CUP','CVE','CZK','DJF','DKK','DOP','DZD','EGP','ERN','ETB','EUR','FJD','FKP','GBP','GEL',
    'GHS','GIP','GMD','GNF','GTQ','GYD','HKD','HNL','HRK','HTG','HUF','IDR','ILS','INR','IQD','IRR',
    'ISK','JMD','JOD','JPY','KES','KGS','KHR','KMF','KPW','KRW','KWD','KYD','KZT','LAK','LBP','LKR','LRD',
    'LSL','LYD','MAD','MDL','MGA','MKD','MMK','MNT','MOP','MRU','MUR','MVR','MWK','MXN','MYR','MZN',
    'NAD','NGN','NIO','NOK','NPR','NZD','OMR','PAB','PEN','PGK','PHP','PKR','PLN','PYG','QAR','RON',
    'RSD','RUB','RWF','SAR','SBD','SCR','SDG','SEK','SGD','SHP','SLE','SLL','SOS','SRD','SSP','STN',
    'SVC','SYP','SZL','THB','TJS','TMT','TND','TOP','TRY','TTD','TWD','TZS','UAH','UGX','USD','UYU',
    'UZS','VES','VND','VUV','WST','XAF','XCD','XCG','XDR','XOF','XPF','XSU','YER','ZAR','ZMW','ZWG',
    'ZWL'
  ];
  zero_digit_currencies text[] := ARRAY[
    'AFN','ALL','BIF','CLP','DJF','GNF','IQD','IRR','ISK','JPY','KMF','KPW','KRW','LAK','LBP',
    'MGA','MMK','PYG','RSD','RWF','SLL','SOS','SYP','UGX','VND','VUV','XAF','XOF','XPF','YER'
  ];
  three_digit_currencies text[] := ARRAY['BHD','JOD','KWD','LYD','OMR','TND'];
BEGIN
  IF EXISTS (
    SELECT 1 FROM "ExternalEvent"
    WHERE ("cost" <> 0 OR ("costMax" IS NOT NULL AND "costMax" <> 0))
      AND NOT ("currency" = ANY(supported_currencies))
  ) THEN
    RAISE EXCEPTION 'ExternalEvent has a priced record with an unsupported currency; review legacy catalog data before migrating';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "ExternalEvent"
    WHERE "cost"::text IN ('NaN','Infinity','-Infinity')
      OR "cost" < 0
      OR ("costMax" IS NOT NULL AND (
        "costMax"::text IN ('NaN','Infinity','-Infinity') OR "costMax" < 0 OR "costMax" < "cost"
      ))
      OR "cost"::numeric <> trunc("cost"::numeric,
        CASE WHEN "currency" = ANY(zero_digit_currencies) THEN 0
             WHEN "currency" = ANY(three_digit_currencies) THEN 3 ELSE 2 END)
      OR ("costMax" IS NOT NULL AND "costMax"::numeric <> trunc("costMax"::numeric,
        CASE WHEN "currency" = ANY(zero_digit_currencies) THEN 0
             WHEN "currency" = ANY(three_digit_currencies) THEN 3 ELSE 2 END))
      OR "cost"::numeric * CASE WHEN "currency" = ANY(zero_digit_currencies) THEN 1
          WHEN "currency" = ANY(three_digit_currencies) THEN 1000 ELSE 100 END > 9223372036854775807::numeric
      OR ("costMax" IS NOT NULL AND "costMax"::numeric * CASE
          WHEN "currency" = ANY(zero_digit_currencies) THEN 1
          WHEN "currency" = ANY(three_digit_currencies) THEN 1000 ELSE 100 END > 9223372036854775807::numeric)
  ) THEN
    RAISE EXCEPTION 'ExternalEvent has an invalid or sub-minor-unit price; review legacy catalog data before migrating';
  END IF;

  ALTER TABLE "ExternalEvent" ADD COLUMN "costMinor" BIGINT;
  ALTER TABLE "ExternalEvent" ADD COLUMN "costMaxMinor" BIGINT;

  UPDATE "ExternalEvent"
  SET "costMinor" = ("cost"::numeric * CASE
        WHEN "currency" = ANY(zero_digit_currencies) THEN 1
        WHEN "currency" = ANY(three_digit_currencies) THEN 1000 ELSE 100 END)::BIGINT,
      "costMaxMinor" = CASE WHEN "costMax" IS NULL THEN NULL ELSE
        ("costMax"::numeric * CASE
          WHEN "currency" = ANY(zero_digit_currencies) THEN 1
          WHEN "currency" = ANY(three_digit_currencies) THEN 1000 ELSE 100 END)::BIGINT
      END;

  ALTER TABLE "ExternalEvent" ALTER COLUMN "costMinor" SET DEFAULT 0;
  ALTER TABLE "ExternalEvent" ALTER COLUMN "costMinor" SET NOT NULL;
  ALTER TABLE "ExternalEvent" DROP COLUMN "cost";
  ALTER TABLE "ExternalEvent" DROP COLUMN "costMax";
  ALTER TABLE "ExternalEvent" ADD CONSTRAINT "ExternalEvent_exact_price_range_check"
    CHECK ("costMinor" >= 0 AND ("costMaxMinor" IS NULL OR "costMaxMinor" >= "costMinor"));
END;
$migration$;
