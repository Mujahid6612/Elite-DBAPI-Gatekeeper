'use strict';

/**
 * UNIT TEST — services/gatewayConnectorWake.js and the "gatewayConnector" block field.
 *
 * The wake signal is an optional side effect bolted onto the main request path, so the
 * properties that matter are the negative ones: it fires ONLY for a listed action whose
 * procedure succeeded, and nothing it does - a missing setting, a slow or failing SQS -
 * can throw into the request, take longer than its timeout, or change what is returned.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Tenant = require('../../config/tenant');
const tenantRegistry = require('../../config/tenantRegistry');
const { notifyAfterAction, signalFor, procedureSucceeded } = require('../../services/gatewayConnectorWake');

const OK = JSON.stringify({ JHeader: { ActionCode: 0, Message: 'Success' }, JData: { id: 7 } });
const FAILED = JSON.stringify({ JHeader: { ActionCode: 3, Message: 'Invalid input' }, JData: null });

const block = new Tenant({
  projectName: 'Elite',
  sources: ['NativeApp'],
  target: 'DBAPI',
  gatewayConnector: { source: 'elite', actions: { 'CMN.I.OUTBOUND_MESSAGE': 'email', 'CMN.I.OUTBOUND_BATCH': '' } }
});
const QUEUE = 'https://sqs.eu-west-1.amazonaws.com/123456789012/gc-wake';

test('the procedure output counts as success only when JHeader reports code 0', () => {
  assert.equal(procedureSucceeded(OK), true);
  assert.equal(procedureSucceeded(JSON.stringify(OK)), true); // double-encoded
  assert.equal(procedureSucceeded(FAILED), false);
  assert.equal(procedureSucceeded('ORA-06550: line 1'), false);
  assert.equal(procedureSucceeded(JSON.stringify({ JData: {} })), false);
});

test('a MySQL (request_handler) output counts by jHeader.responseCode', () => {
  assert.equal(
    procedureSucceeded(JSON.stringify({ jHeader: { responseCode: 0, message: 'OK', status: 'success' }, jData: {} })),
    true
  );
  assert.equal(procedureSucceeded(JSON.stringify({ jHeader: { responseCode: '0' } })), true);
  assert.equal(procedureSucceeded(JSON.stringify(JSON.stringify({ jHeader: { responseCode: 0 } }))), true); // double-encoded
  assert.equal(procedureSucceeded(JSON.stringify({ jHeader: { responseCode: 3, message: 'Invalid' } })), false);
  assert.equal(procedureSucceeded(JSON.stringify({ jHeader: { message: 'no code' } })), false);
});

test('a signal is due only for a listed action code (any case) that succeeded', () => {
  assert.deepEqual(signalFor(block, 'cmn.i.outbound_message', OK), { source: 'elite', channel: 'email' });
  assert.deepEqual(signalFor(block, 'CMN.I.OUTBOUND_BATCH', OK), { source: 'elite' }); // every channel
  assert.equal(signalFor(block, 'CMN.I.OUTBOUND_MESSAGE', FAILED), null);
  assert.equal(signalFor(block, 'CMN.S.SOMETHING_ELSE', OK), null);
  assert.equal(signalFor(new Tenant({ projectName: 'x' }), 'CMN.I.OUTBOUND_MESSAGE', OK), null);
});

test('the shipped config signals every BlinkRide action the DB team listed (SCRUM-684)', () => {
  const br = tenantRegistry.allBlocks().find((b) => b.gatewayConnector && b.gatewayConnector.source === 'br');
  const listed = `
    GWC.I.OUTBOUND_MESSAGE
    CMN.S.DRIVER_REGISTRATION_OTP
    CMN.S.FORGOT_USERNAME_OTP
    CUS.S.DELETE_PROFILE_OTP
    CUS.S.FORGOT_PASSWORD_OTP
    CUS.S.LOGIN_WITHOUT_PASSWORD
    CUS.S.REGISTER_OTP
    DRV.S.CHANGE_DEPOSIT_INFO_OTP
    DRV.S.FORGOT_PASSWORD_OTP
    CMN.S.GET_USERNAME
    CUS.I.ACCOUNT_USER
    CUS.I.CONTACT_US
    CUS.I.INVITE_ACCOUNT_USER
    TRP.I.LOST_AND_FOUND
    DRV.I.SUBMIT_REQUEST_FOR_ADDITIONAL_CHARGES
    DRV.I.SUBMIT_REQUEST_FOR_JOIN_FLEET
    DRV.I.SUBMIT_REQUEST_FOR_LOST_OR_FOUND_ITEM
    DRV.I.SUBMIT_REQUEST_FOR_REGISTRATION
    DRV.I.SUBMIT_REQUEST_FOR_REVIEW_UPLOADED_DOCUMENTS
    DRV.I.SUBMIT_REQUEST_FOR_UPDATE_DEPOSIT_INFORMATION
    DRV.I.SUBMIT_REQUEST_FOR_UPDATE_LICENSE_INFORMATION
    DRV.I.SUBMIT_REQUEST_FOR_VEHICLE_CHANGE
    DRV.I.SUBMIT_REQUEST_FOR_WITHDRAWL
    CUS.I.TRIP_RECEIPT_EMAIL
    CMN.S.DELETE_DRIVER_OTP
    DRV.I.OTP_TO_PHONE_NUMBER
  `
    .trim()
    .split(/\s+/);
  assert.equal(listed.length, 26);
  const mysqlOk = JSON.stringify({ jHeader: { responseCode: 0 } });
  for (const code of listed) assert.deepEqual(signalFor(br, code, mysqlOk), { source: 'br' }, code);
  // These only read or update rows, so they must not start another read.
  for (const code of ['GWC.S.PENDING_OUTBOUND_MESSAGES', 'GWC.U.OUTBOUND_MESSAGE_STATUS']) {
    assert.equal(signalFor(br, code, mysqlOk), null, code);
  }
});

test('the shipped config signals the same actions for Elite and XYZ (SCRUM-684)', () => {
  const actionsOf = (source) => {
    const found = tenantRegistry.allBlocks().find((b) => b.gatewayConnector && b.gatewayConnector.source === source);
    return [...found.gatewayConnector.actions.keys()].sort();
  };
  const expected = ['A.CALL.TABLE', 'A.EMAIL.OTP', 'A.MESSAGE.QUEUE', 'A.PHONE.OTP', 'GWC.I.OUTBOUND_MESSAGE'];
  assert.deepEqual(actionsOf('elite'), expected);
  assert.deepEqual(actionsOf('xyz'), expected);
});

test('the shipped config signals every GFT action that adds to outbound_msgs', () => {
  const gft = tenantRegistry.allBlocks().find((b) => b.gatewayConnector && b.gatewayConnector.source === 'gft');
  assert.equal(gft.target, 'GFTADMIN');
  const expected = `
    GWC.I.OUTBOUND_MESSAGE
    AUT.I.OTP
    AUT.S.FORGOT_PASSWORD_OTP
    AUT.S.FORGOT_LOGIN_ID
    AUT.S.VERIFY_OTP
    AUT.S.VERIFY_EXISTING_NUMBER
    CUS.U.CUSTOMER
    CUS.D.CUSTOMER
    DOC.U.MANAGEMENT
    ORD.I.PRODUCT_APPOINTMENT
    ORD.I.PHYSICAL_SELL_REQUEST
    CMN.I.SEND_FEEDBACK
    CMN.I.APP_INFO
    ADM.S.LOGIN
    ADM.I.LOGIN_OTP
    ADM.S.FORGOT_PASSWORD
  `
    .trim()
    .split(/\s+/);
  assert.deepEqual([...gft.gatewayConnector.actions.keys()].sort(), expected.sort());
  const mysqlOk = JSON.stringify({ jHeader: { responseCode: 0 } });
  for (const code of expected) assert.deepEqual(signalFor(gft, code, mysqlOk), { source: 'gft' }, code);
});

test('it sends the JSON signal to the queue when everything lines up', async () => {
  const sent = [];
  const ok = await notifyAfterAction(block, 'CMN.I.OUTBOUND_MESSAGE', OK, {
    queueUrl: QUEUE,
    send: async (url, body) => sent.push({ url, body })
  });
  assert.equal(ok, true);
  assert.deepEqual(sent, [{ url: QUEUE, body: '{"source":"elite","channel":"email"}' }]);
});

test('it does nothing when switched off or not warranted', async () => {
  const send = async () => assert.fail('must not send');
  assert.equal(await notifyAfterAction(block, 'CMN.I.OUTBOUND_MESSAGE', OK, { queueUrl: '', send }), false);
  assert.equal(await notifyAfterAction(block, 'CMN.S.SOMETHING_ELSE', OK, { queueUrl: QUEUE, send }), false);
  assert.equal(await notifyAfterAction(block, 'CMN.I.OUTBOUND_MESSAGE', FAILED, { queueUrl: QUEUE, send }), false);
});

test('a failing or slow SQS never throws and never waits past the timeout', async () => {
  const failing = await notifyAfterAction(block, 'CMN.I.OUTBOUND_MESSAGE', OK, {
    queueUrl: QUEUE,
    send: async () => {
      throw new Error('AccessDenied');
    }
  });
  assert.equal(failing, false);

  const started = Date.now();
  const slow = await notifyAfterAction(block, 'CMN.I.OUTBOUND_MESSAGE', OK, {
    queueUrl: QUEUE,
    timeoutMs: 100,
    // Ignores the abort signal entirely: the bound must still hold.
    send: () => new Promise((resolve) => setTimeout(resolve, 5000).unref())
  });
  assert.equal(slow, false);
  assert.ok(Date.now() - started < 1000);
});

/** Writes a tenant configuration with one database block carrying `gatewayConnector`. */
function registryWith(gatewayConnector) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbgk-wake-'));
  const file = path.join(dir, 'tenants.json');
  const document = {
    default: { projectName: 'Self', companyNum: '999', whitelistedIPs: '*', logType: 1, logPath: '~/Log' },
    databases: [
      {
        projectName: 'Elite',
        sources: ['NativeApp'],
        target: 'DBAPI',
        companyNum: '101',
        procName: 'PKG.ACTIONS',
        dbType: 2,
        gatewayConnector
      }
    ]
  };
  fs.writeFileSync(file, JSON.stringify(document), 'utf8');
  return () => tenantRegistry.readTenantRegistry(file);
}

test('the registry accepts a valid gatewayConnector field and rejects mistakes at load', () => {
  const ok = registryWith({ source: 'elite', actions: { 'CMN.I.OUTBOUND_MESSAGE': 'email' } })();
  assert.equal(ok.blocks[0].gatewayConnector.actions.get('CMN.I.OUTBOUND_MESSAGE'), 'email');

  assert.throws(registryWith({ source: 'Elite!', actions: { X: 'email' } }), /"source" must be/);
  assert.throws(registryWith({ source: 'elite', actions: {} }), /"actions" must map/);
  assert.throws(registryWith({ source: 'elite', actions: { X: 'fax' } }), /channel must be one of/);
  assert.throws(registryWith({ source: 'elite', actions: { X: 'sms' }, queue: 'x' }), /unknown field "queue"/);
});

test('the shipped configuration wakes the right GatewayConnector source for each database', () => {
  const { blocks } = tenantRegistry.readTenantRegistry(path.join(__dirname, '..', '..', 'config', 'tenants.jsonc'));
  const byTarget = (target) => blocks.find((b) => String(b.target).toUpperCase() === target);

  for (const [target, source] of [
    ['DBAPI', 'elite'],
    ['XYZAPI', 'xyz'],
    ['BRAPI', 'br'],
    ['GFTADMIN', 'gft']
  ]) {
    assert.deepEqual(signalFor(byTarget(target), 'GWC.I.OUTBOUND_MESSAGE', OK), { source }, target);
    // GatewayConnector's own reads and status updates must never wake it, or it would loop.
    for (const own of [
      'GWC.S.PENDING_OUTBOUND_MESSAGES',
      'GWC.U.OUTBOUND_MESSAGE_STATUS',
      'GWC.S.PENDING_OUTBOUND_MESSAGE_BY_ID'
    ]) {
      assert.equal(signalFor(byTarget(target), own, OK), null, `${target} ${own}`);
    }
  }
  // GatewayConnector does not read this database.
  assert.equal(byTarget('GFTAPI').gatewayConnector, null);
  // A login code, the most time-critical message.
  const loginCode = JSON.stringify({ jHeader: { responseCode: 0 }, jData: {} });
  assert.deepEqual(signalFor(byTarget('BRAPI'), 'CUS.S.LOGIN_WITHOUT_PASSWORD', loginCode), { source: 'br' });
});
