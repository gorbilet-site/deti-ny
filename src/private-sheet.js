import { readEventGrid } from './sheet.js';

const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const sheetScope = 'https://www.googleapis.com/auth/spreadsheets.readonly';

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/=+$/u, '').replaceAll('+', '-').replaceAll('/', '_');
}

async function getSheetToken(serviceAccount, fetcher) {
  let credentials;
  try {
    credentials = JSON.parse(serviceAccount);
  } catch {
    throw new Error('Invalid Sheets service account JSON');
  }
  const { client_email: email, private_key: pem, type } = credentials ?? {};
  if (type !== 'service_account' || typeof email !== 'string' || typeof pem !== 'string') {
    throw new Error('Invalid Sheets service account');
  }
  const der = Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/gu, '')), (char) => char.charCodeAt(0));
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('pkcs8', der, algorithm, false, ['sign']);
  const encode = (value) => base64url(new TextEncoder().encode(JSON.stringify(value)));
  const now = Math.floor(Date.now() / 1000);
  const claim = encode({ iss: email, scope: sheetScope, aud: tokenEndpoint, iat: now, exp: now + 300 });
  const unsigned = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + claim;
  const signature = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(unsigned));
  const response = await fetcher(tokenEndpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: unsigned + '.' + base64url(new Uint8Array(signature)),
    }),
  });
  if (!response.ok) throw new Error('Sheets authorization failed');
  const { access_token: token } = await response.json();
  if (typeof token !== 'string' || !token) throw new Error('Sheets authorization failed');
  return token;
}

export function hasPrivateSheet(env) {
  return Boolean(env.SHEETS_SPREADSHEET_ID || env.SHEETS_SERVICE_ACCOUNT_JSON || env.SHEETS_RELAY_URL || env.SHEETS_RELAY_TOKEN);
}

async function readEventsFromRelay(env, fetcher) {
  const endpoint = new URL(env.SHEETS_RELAY_URL);
  const token = env.SHEETS_RELAY_TOKEN;
  if (endpoint.origin !== 'https://script.google.com' || endpoint.username || endpoint.password ||
      !/^\/macros\/s\/[\w-]+\/exec$/u.test(endpoint.pathname) || !/^[\da-f]{64}$/u.test(token || '')) {
    throw new Error('Invalid Sheets relay settings');
  }
  const signal = AbortSignal.timeout(25000);
  let response = await fetcher(endpoint, {
    method: 'POST', redirect: 'manual', signal,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
  });
  if (response.status === 302 || response.status === 303) {
    const location = response.headers.get('Location');
    const next = location && new URL(location, endpoint);
    if (!next || next.origin !== 'https://script.googleusercontent.com' || next.username || next.password ||
        next.pathname !== '/macros/echo') throw new Error('Unexpected Sheets relay redirect');
    await response.body?.cancel();
    response = await fetcher(next, { redirect: 'error', signal });
  }
  if (!response.ok) throw new Error('Sheets relay unavailable');
  const result = await response.json();
  return result.rows;
}

async function readEventsFromSheets(env, fetcher) {
  const id = env.SHEETS_SPREADSHEET_ID?.trim();
  const tab = env.SHEETS_EVENTS_TAB?.trim() || 'Лист1';
  if (!id || !/^[\w-]+$/u.test(id) || !env.SHEETS_SERVICE_ACCOUNT_JSON) throw new Error('Incomplete private sheet settings');
  const token = await getSheetToken(env.SHEETS_SERVICE_ACCOUNT_JSON, fetcher);
  const url = new URL('https://sheets.googleapis.com/v4/spreadsheets/' + id);
  url.searchParams.set('ranges', "'" + tab.replaceAll("'", "''") + "'!A1:AZ1501");
  url.searchParams.set('fields', 'sheets(data(rowData(values(formattedValue,hyperlink,effectiveFormat(numberFormat(type),textFormat(link)),effectiveValue(numberValue),textFormatRuns(format(link))))))');
  const response = await fetcher(url, {
    headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error('Private sheet unavailable');
  const result = await response.json();
  return result.sheets?.[0]?.data?.[0]?.rowData;
}

export async function readPrivateEvents(env, fetcher) {
  const rows = env.SHEETS_RELAY_URL || env.SHEETS_RELAY_TOKEN
    ? await readEventsFromRelay(env, fetcher) : await readEventsFromSheets(env, fetcher);
  if (!Array.isArray(rows)) throw new Error('Private sheet has no event columns');
  return readEventGrid(rows);
}
