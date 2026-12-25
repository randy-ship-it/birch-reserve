-- Permanent Issue 01 QR codes for The Birch, Rosedale (additive, idempotent).
-- Mirrors artifacts/api-server/src/lib/adserver/store.ts boot DDL seeds.

INSERT INTO ad_qr_links (code, slot_key, destination_url, utm_campaign, kind, location_label, active, is_test)
VALUES
  (
    'birch-rs01-cj-escapes',
    'pub-rosedale-01.p06',
    'https://calmjoints.org/?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p06-escapes',
    'rosedale-01',
    'sponsor',
    'The Birch Rosedale 01 · Page 06 Escapes (Calm Joints)',
    true,
    false
  ),
  (
    'birch-rs01-cj-home',
    'pub-rosedale-01.p09',
    'https://calmjoints.org/?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p09-home',
    'rosedale-01',
    'sponsor',
    'The Birch Rosedale 01 · Page 09 Directory (Calm Joints)',
    true,
    false
  ),
  (
    'birch-rs01-club-back',
    'pub-rosedale-01.p12',
    'https://birchreserve.net/thebirch/rosedale?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p12-back',
    'rosedale-01',
    'reader',
    'The Birch Rosedale 01 · Page 12 Back Cover (The Birch Club)',
    true,
    false
  ),
  (
    'birch-rs01-survey',
    'pub-rosedale-01.p04',
    'https://birchreserve.net/thebirch/rosedale/survey?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p04-survey',
    'rosedale-01',
    'survey',
    'The Birch Rosedale 01 · Page 04 The Rosedale Survey',
    true,
    false
  ),
  (
    'birch-rs01-blind-table',
    'pub-rosedale-01.p10',
    'https://birchreserve.net/editions/rosedale/01/the-table.html?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p10-blind-table#blind-table',
    'rosedale-01',
    'reader',
    'The Birch Rosedale 01 · Page 10 Blind Table Ballot',
    true,
    false
  ),
  (
    'birch-rs01-partner-obc',
    'pub-rosedale-01.p20',
    'https://birchreserve.net/editions/rosedale/request?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p20-partner-obc',
    'rosedale-01',
    'sponsor',
    'The Birch Rosedale 01 · Page 20 Back Cover (Business Inquiries)',
    true,
    false
  ),
  (
    'birch-rs01-cover-digital',
    'pub-rosedale-01.p01',
    'https://birchreserve.net/thebirch/rosedale?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p01-cover',
    'rosedale-01',
    'reader',
    'The Birch Rosedale 01 · Page 01 Cover (Digital Edition)',
    true,
    false
  )
ON CONFLICT (code) DO NOTHING;
