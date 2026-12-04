function doPost(request) {
  const props = PropertiesService.getScriptProperties();
  const expected = props.getProperty('RELAY_TOKEN_SHA256');
  const raw = request?.postData?.contents;
  if (!raw || raw.length > 160 || !expected) return relayResponse({ error: 'Unauthorized' });
  let supplied;
  try {
    supplied = JSON.parse(raw)?.token;
  } catch {
    return relayResponse({ error: 'Unauthorized' });
  }
  if (typeof supplied !== 'string' || !/^[\da-f]{64}$/.test(supplied) || !/^[\da-f]{64}$/.test(expected)) {
    return relayResponse({ error: 'Unauthorized' });
  }
  const actual = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, supplied, Utilities.Charset.UTF_8)
    .map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  if (mismatch) return relayResponse({ error: 'Unauthorized' });

  try {
    return relayResponse({ rows: eventRows(props) });
  } catch {
    return relayResponse({ error: 'Sheet unavailable' });
  }
}

function eventRows(props) {
  const id = props.getProperty('SPREADSHEET_ID');
  const tab = props.getProperty('EVENTS_TAB') || 'Лист1';
  const range = "'" + tab.replaceAll("'", "''") + "'!A1:AZ1501";
  const fields = 'sheets(data(rowData(values(formattedValue,hyperlink,effectiveFormat(numberFormat(type),textFormat(link)),effectiveValue(numberValue),textFormatRuns(format(link))))))';
  const data = Sheets.Spreadsheets.get(id, { ranges: [range], fields });
  return data.sheets[0].data[0].rowData;
}

function relayResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
