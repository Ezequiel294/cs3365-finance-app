/**
 * The Gmail Apps Script served to the user as Code.gs (class diagram 11). It runs in the
 * user's own Google account, reads the key from Script Properties (never from its source),
 * and talks to the product only through the three /ingest/gmail routes. `__API_BASE__` is
 * filled in with this deployment's API base URL by ConnectionService. This string is the
 * single source for the script; the unit test runs exactly this text in a VM.
 */
export const GMAIL_SCRIPT = `// Finance App - Gmail Apps Script (class diagram 11, contracts/gmail-ingest.md).
// Runs in the user's own Google account. The key lives in Script Properties (INGEST_TOKEN),
// never in this source. API_BASE is filled in by the product when it serves this script.
var API_BASE = '__API_BASE__';
var LABEL = 'financeapp-processed';

function token_() {
  return PropertiesService.getScriptProperties().getProperty('INGEST_TOKEN');
}

function request_(path, method, payload) {
  var options = {
    method: method,
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token_() },
  };
  if (payload) {
    options.contentType = 'message/rfc822';
    options.payload = payload;
  }
  return UrlFetchApp.fetch(API_BASE + path, options);
}

// Checks the key, then creates a 5-minute trigger for run().
function setup() {
  var response = request_('/ingest/gmail/config', 'get');
  if (response.getResponseCode() !== 200) {
    console.error('Setup failed: the key was not accepted');
    return;
  }
  ScriptApp.newTrigger('run').timeBased().everyMinutes(5).create();
  console.log('Setup complete');
}

// Sends each unlabelled alert; labels it only after a 2xx; always ends with a heartbeat.
function run() {
  var senders = ['notificacionbac@baccredomatic.cr', 'bncontacto@bncr.fi.cr'];
  var query = 'from:(' + senders.join(' OR ') + ') -label:' + LABEL;
  var threads = GmailApp.search(query);
  var label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  for (var t = 0; t < threads.length; t++) {
    var messages = threads[t].getMessages();
    for (var m = 0; m < messages.length; m++) {
      var message = messages[m];
      var code = send_(message);
      if (code === 401) {
        removeTrigger_();
        return;
      }
      if (code >= 200 && code < 300) {
        message.getThread().addLabel(label);
      }
      // 5xx or a network error: leave it unlabelled, so the next run sends it again.
    }
  }
  heartbeat_();
}

function send_(message) {
  try {
    var response = request_('/ingest/gmail', 'post', message.getRawContent());
    return response.getResponseCode();
  } catch (e) {
    return 0;
  }
}

function heartbeat_() {
  try {
    request_('/ingest/gmail/heartbeat', 'post');
  } catch (e) {
    // A failed heartbeat is retried on the next run.
  }
}

function removeTrigger_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'run') ScriptApp.deleteTrigger(triggers[i]);
  }
}
`;
