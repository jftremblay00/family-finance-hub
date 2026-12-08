/**
 * Family Finance Hub ↔ Google Sheets bridge.
 *
 * Paste this into Extensions → Apps Script of the Google Sheet, then
 * Deploy → Manage deployments → Edit → New version (Execute as: Me, Access: Anyone).
 * Keep the same /exec URL in the app.
 *
 * - POST: the app sends { "Tab name": [rows...] }. Every tab is rewritten, including
 *   new tabs such as "Transfers". Columns are the union of all row keys.
 * - GET ?action=export&callback=fn: returns every tab as fn({ "Tab name": [rows...] }).
 */
function doPost(e) {
  var payload = JSON.parse(e.postData.contents);
  var book = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(payload).forEach(function (name) {
    var rows = payload[name] || [];
    var sheet = book.getSheetByName(name) || book.insertSheet(name);
    sheet.clearContents();
    var headers = [];
    rows.forEach(function (row) {
      Object.keys(row).forEach(function (key) {
        if (headers.indexOf(key) === -1) headers.push(key);
      });
    });
    if (!headers.length) return;
    var values = rows.map(function (row) {
      return headers.map(function (key) {
        var value = row[key];
        return value === undefined || value === null ? "" : value;
      });
    });
    // Write as plain text so dates like 2026-03 are not turned into timestamps.
    var range = sheet.getRange(1, 1, values.length + 1, headers.length);
    range.setNumberFormat("@");
    range.setValues([headers].concat(values));
  });
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var params = (e && e.parameter) || {};
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var data = {};
  if (params.action === "export") {
    book.getSheets().forEach(function (sheet) {
      var values = sheet.getDataRange().getValues();
      if (values.length < 1 || values[0].join("") === "") {
        data[sheet.getName()] = [];
        return;
      }
      var headers = values[0];
      data[sheet.getName()] = values.slice(1).map(function (row) {
        var item = {};
        headers.forEach(function (header, index) {
          if (header !== "") item[header] = row[index];
        });
        return item;
      });
    });
  }
  var body = JSON.stringify(data);
  if (params.callback && /^[A-Za-z0-9_.$]+$/.test(params.callback)) {
    return ContentService.createTextOutput(params.callback + "(" + body + ")").setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}
