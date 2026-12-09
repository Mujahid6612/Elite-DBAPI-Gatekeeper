'use strict';

/**
 * UNIT TEST — config/tenantRegistry.js.
 *
 * Guards the three things the JSON migration is FOR:
 *
 *  1. many-to-one — several sources sharing one database block, which is the whole
 *     point of listing `sources` as an array;
 *  2. the three credential sources (encrypted connectionString / envPrefix / default)
 *     and the pool identity that decides whether two blocks share a pool;
 *  3. that an invalid file is rejected at LOAD with every problem at once, rather than
 *     one broken source at a time in production.
 */

// Must precede the config requires: config/env.js FREEZES its values at load, so a
// key set later would not reach the decryption path. This mirrors how the deployment
// works - the passphrase is present before the process starts.
process.env.CONFIG_ENCRYPTION_KEY = 'test-key';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tenantRegistry = require('../../config/tenantRegistry');
const { encryptString } = require('../../utils/encryption');

/** The three fields every database block must now declare. */
const DB_DEFAULTS = { companyNum: '101', procName: 'PKG.ACTIONS', dbType: 2 };

const BASE_DEFAULT = { projectName: 'Self', companyNum: '999', whitelistedIPs: '*', logType: 1, logPath: '~/Log' };

/** Writes a tenant configuration to a throwaway file and returns its path. */
function writeConfig(document) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbgk-tenants-'));
  const file = path.join(dir, 'tenants.json');
  fs.writeFileSync(file, JSON.stringify({ default: BASE_DEFAULT, ...document }), 'utf8');
  return file;
}

const THREE_APPS_ONE_DB = {
  databases: [
    {
      projectName: 'elite_main',
      sources: ['NativeApp', 'WebApp', 'EliteWebsite'],
      target: 'DBAPI',
      companyNum: '101',
      procName: 'REQUEST_HANDLER.ACTIONS',
      dbType: 2,
      logType: 0,
      logPath: '~/Log',
      whitelistedIPs: '*'
    }
  ]
};

test('three sources on one block all reach the SAME database and settings', () => {
  const registry = tenantRegistry.readTenantRegistry(writeConfig(THREE_APPS_ONE_DB));

  const blocks = ['NativeApp', 'WebApp', 'EliteWebsite'].map((source) =>
    tenantRegistry.resolveTenant(source, 'DBAPI', registry)
  );

  assert.ok(blocks.every(Boolean), 'every listed source must route');
  assert.equal(blocks[0], blocks[1], 'same object, not merely equal values');
  assert.equal(blocks[1], blocks[2]);
  assert.deepEqual(
    blocks.map((b) => `${b.companyNum}/${b.procName}`),
    ['101/REQUEST_HANDLER.ACTIONS', '101/REQUEST_HANDLER.ACTIONS', '101/REQUEST_HANDLER.ACTIONS']
  );
});

test('one-to-one and many-to-one coexist in the same file', () => {
  const registry = tenantRegistry.readTenantRegistry(
    writeConfig({
      databases: [
        { projectName: 'shared', sources: ['AppA', 'AppB'], target: 'DBAPI', ...DB_DEFAULTS, companyNum: '101' },
        { projectName: 'private', sources: ['AppC'], target: 'DBAPI', ...DB_DEFAULTS, companyNum: '102' }
      ]
    })
  );

  assert.equal(tenantRegistry.resolveTenant('AppA', 'DBAPI', registry).projectName, 'shared');
  assert.equal(tenantRegistry.resolveTenant('AppB', 'DBAPI', registry).projectName, 'shared');
  assert.equal(tenantRegistry.resolveTenant('AppC', 'DBAPI', registry).projectName, 'private');
  assert.equal(tenantRegistry.resolveTenant('AppC', 'DBAPI', registry).companyNum, '102');
});

test('the same source may serve different targets', () => {
  const registry = tenantRegistry.readTenantRegistry(
    writeConfig({
      databases: [
        { projectName: 'main', sources: ['AppA'], target: 'DBAPI', ...DB_DEFAULTS },
        { projectName: 'reporting', sources: ['AppA'], target: 'REPORTING', ...DB_DEFAULTS }
      ]
    })
  );

  assert.equal(tenantRegistry.resolveTenant('AppA', 'DBAPI', registry).projectName, 'main');
  assert.equal(tenantRegistry.resolveTenant('AppA', 'REPORTING', registry).projectName, 'reporting');
});

test('an unconfigured pair resolves to null rather than to some default', () => {
  const registry = tenantRegistry.readTenantRegistry(writeConfig(THREE_APPS_ONE_DB));

  assert.equal(tenantRegistry.resolveTenant('Unknown', 'DBAPI', registry), null);
  assert.equal(tenantRegistry.resolveTenant('NativeApp', 'REPORTING', registry), null);
  assert.equal(tenantRegistry.resolveTenant('', '', registry), null);
});

test('matching ignores case and surrounding whitespace', () => {
  const registry = tenantRegistry.readTenantRegistry(writeConfig(THREE_APPS_ONE_DB));

  for (const [source, target] of [
    ['nativeapp', 'dbapi'],
    ['NATIVEAPP', 'DBAPI'],
    ['NativeApp', ' DBAPI ']
  ]) {
    assert.equal(
      tenantRegistry.resolveTenant(source, target, registry).projectName,
      'elite_main',
      `${source}/${target}`
    );
  }
});

test('the default block is always available, for pre-parse logging and the IP gate', () => {
  const registry = tenantRegistry.readTenantRegistry(writeConfig(THREE_APPS_ONE_DB));
  const fallback = tenantRegistry.defaultTenant(registry);

  assert.equal(fallback.companyNum, '999');
  assert.equal(fallback.logType, 1);
  assert.equal(fallback.isIPWhitelisted('1.2.3.4', true), true, 'the gate runs against this block');
});

/* ─────────────────────────  credentials and pool identity  ───────────────────────── */

test('an encrypted connectionString is decrypted and split into Oracle credentials', () => {
  const cipherText = encryptString('Data Source=ELDevWan;user id=SCOTT;password=TIGER;', 'test-key');
  const registry = tenantRegistry.readTenantRegistry(
    writeConfig({
      databases: [
        {
          projectName: 'enc',
          sources: ['AppA'],
          target: 'DBAPI',
          ...DB_DEFAULTS,
          connectionString: cipherText,
          poolMax: 2
        }
      ]
    })
  );

  const connection = tenantRegistry.connectionFor(tenantRegistry.resolveTenant('AppA', 'DBAPI', registry));

  assert.equal(connection.user, 'SCOTT');
  assert.equal(connection.password, 'TIGER');
  assert.equal(connection.connectString, 'ELDevWan', 'Data Source becomes the Oracle connect string');
  assert.equal(connection.poolMax, 2);
});

test('envPrefix reads the three environment variables instead', () => {
  const registry = tenantRegistry.readTenantRegistry(
    writeConfig({
      databases: [{ projectName: 'env', sources: ['AppA'], target: 'DBAPI', ...DB_DEFAULTS, envPrefix: 'DB_TEST' }]
    })
  );

  process.env.DB_TEST_USER = 'envuser';
  process.env.DB_TEST_PASSWORD = 'envpass';
  process.env.DB_TEST_CONNECT_STRING = 'ENVCONN';

  const connection = tenantRegistry.connectionFor(tenantRegistry.resolveTenant('AppA', 'DBAPI', registry));
  assert.equal(connection.user, 'envuser');
  assert.equal(connection.connectString, 'ENVCONN');
  assert.equal(connection.poolKey, 'env:DB_TEST');
});

test('a block with neither falls back to the default ORACLE_* variables', () => {
  const registry = tenantRegistry.readTenantRegistry(
    writeConfig({ databases: [{ projectName: 'plain', sources: ['AppA'], target: 'DBAPI', ...DB_DEFAULTS }] })
  );

  process.env.ORACLE_USER = 'oracleuser';
  const connection = tenantRegistry.connectionFor(tenantRegistry.resolveTenant('AppA', 'DBAPI', registry));

  assert.equal(connection.user, 'oracleuser');
  assert.equal(connection.poolKey, '', 'the empty key is what makes it share the default pool');
});

test('blocks with the same credentials share a pool key; different ones do not', () => {
  // Pool identity is credentials, not the block name - otherwise two names for one
  // database would open two pools and double the Oracle sessions held.
  const registry = tenantRegistry.readTenantRegistry(
    writeConfig({
      databases: [
        { projectName: 'a', sources: ['AppA'], target: 'DBAPI', ...DB_DEFAULTS, envPrefix: 'DB_SHARED' },
        { projectName: 'b', sources: ['AppB'], target: 'DBAPI', ...DB_DEFAULTS, envPrefix: 'DB_SHARED' },
        { projectName: 'c', sources: ['AppC'], target: 'DBAPI', ...DB_DEFAULTS, envPrefix: 'DB_OTHER' }
      ]
    })
  );

  const key = (source) => tenantRegistry.connectionFor(tenantRegistry.resolveTenant(source, 'DBAPI', registry)).poolKey;

  assert.equal(key('AppA'), key('AppB'), 'same credentials -> one pool');
  assert.notEqual(key('AppA'), key('AppC'), 'different credentials -> separate pools');
});

/* ────────────────────────────────  validation  ──────────────────────────────── */

test('a block claiming a source another block already serves is rejected', () => {
  const file = writeConfig({
    databases: [
      { projectName: 'first', sources: ['AppA'], target: 'DBAPI', ...DB_DEFAULTS },
      { projectName: 'second', sources: ['appa'], target: 'dbapi', ...DB_DEFAULTS }
    ]
  });

  assert.throws(() => tenantRegistry.readTenantRegistry(file), /already served by "first"/);
});

test('declaring both connectionString and envPrefix is rejected as ambiguous', () => {
  const file = writeConfig({
    databases: [
      { projectName: 'x', sources: ['A'], target: 'T', ...DB_DEFAULTS, connectionString: 'abc', envPrefix: 'DB_X' }
    ]
  });

  assert.throws(() => tenantRegistry.readTenantRegistry(file), /not both/);
});

test('a misspelled field is reported rather than silently ignored', () => {
  // Every getter returns '' for an absent key, so a typo would otherwise run the block
  // with a default nobody chose - a wrong companyNum reaching the stored procedure.
  const file = writeConfig({
    databases: [{ projectName: 'x', sources: ['A'], target: 'T', ...DB_DEFAULTS, procname: 'lowercase.typo' }]
  });

  assert.throws(() => tenantRegistry.readTenantRegistry(file), /unknown field "procname"/);
});

test('every problem is reported together, not one per restart', () => {
  const file = writeConfig({
    databases: [{ projectName: 'x', target: 'T', poolMax: 0, bogus: 1 }, { sources: ['B'] }]
  });

  try {
    tenantRegistry.readTenantRegistry(file);
    assert.fail('should have thrown');
  } catch (error) {
    assert.equal(error.name, 'ConfigurationError');
    assert.match(error.message, /"sources" must list at least one source/);
    assert.match(error.message, /"target" is required/);
    assert.match(error.message, /"poolMax" must be a positive whole number/);
    assert.match(error.message, /unknown field "bogus"/);
  }
});

test('a missing default block is rejected: pre-parse logging would have no tenant', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbgk-tenants-'));
  const file = path.join(dir, 'tenants.json');
  fs.writeFileSync(
    file,
    JSON.stringify({ databases: [{ projectName: 'x', sources: ['A'], target: 'T', ...DB_DEFAULTS }] }),
    'utf8'
  );

  assert.throws(() => tenantRegistry.readTenantRegistry(file), /"default" block is missing/);
});

test('an empty databases list is rejected: no request could ever be routed', () => {
  assert.throws(
    () => tenantRegistry.readTenantRegistry(writeConfig({ databases: [] })),
    /no request could ever be routed/
  );
});

test('a malformed or absent file fails with a ConfigurationError naming the path', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbgk-tenants-'));
  const bad = path.join(dir, 'tenants.json');
  fs.writeFileSync(bad, '{ not json', 'utf8');

  assert.throws(() => tenantRegistry.readTenantRegistry(bad), /is not valid JSON/);
  assert.throws(() => tenantRegistry.readTenantRegistry(path.join(dir, 'absent.json')), /could not be read/);
});

test('the shipped config/tenants.jsonc is valid and serves both real clients', () => {
  // Guards the file that actually ships: a typo here takes every client down.
  const registry = tenantRegistry.readTenantRegistry();

  assert.ok(tenantRegistry.resolveTenant('NativeApp', 'DBAPI', registry), 'EliteApp must route');
  assert.ok(tenantRegistry.resolveTenant('WebApp', 'DBAPI', registry), 'EliteID must route');
  assert.equal(tenantRegistry.defaultTenant(registry).companyNum, '999');
});

test('a database block omitting companyNum, procName or dbType is rejected at startup', () => {
  // These load fine but fail EVERY request the block serves: an empty dbType coerces to
  // 0 (OLE DB, rejected) and an empty procName generates `BEGIN (...); END;`. Catching
  // it here is the difference between a failed deploy and a failed customer request.
  const file = writeConfig({
    databases: [{ projectName: 'Elite Dev Database', sources: ['DevApp'], target: 'DBAPI' }]
  });

  try {
    tenantRegistry.readTenantRegistry(file);
    assert.fail('should have thrown');
  } catch (error) {
    assert.match(error.message, /"companyNum" is required on a database block/);
    assert.match(error.message, /"procName" is required on a database block/);
    assert.match(error.message, /"dbType" is required on a database block/);
  }
});

test('the default block does NOT need procName or dbType — it never runs a procedure', () => {
  const registry = tenantRegistry.readTenantRegistry(writeConfig(THREE_APPS_ONE_DB));
  const fallback = tenantRegistry.defaultTenant(registry);

  assert.equal(fallback.procName, '', 'no procedure configured, and none needed');
  assert.equal(fallback.dbType, '');
  assert.equal(fallback.companyNum, '999', 'but it still identifies itself for logging');
});

test('a block carrying ciphertext is reported as needing an encryption key', () => {
  // This is what validateEnv checks to refuse startup when CONFIG_ENCRYPTION_KEY is
  // unset. There is deliberately NO fallback passphrase in config/env.js: a default
  // would put the key back in the repository beside the ciphertext it protects, and a
  // deployment that forgot the variable would start silently and fail later with an
  // opaque `bad decrypt` instead of a clear message at boot.
  const withCipher = tenantRegistry.readTenantRegistry(
    writeConfig({
      databases: [{ projectName: 'enc', sources: ['A'], target: 'T', ...DB_DEFAULTS, connectionString: 'abc' }]
    })
  );
  assert.equal(tenantRegistry.requiresEncryptionKey(withCipher), true);

  const withoutCipher = tenantRegistry.readTenantRegistry(writeConfig(THREE_APPS_ONE_DB));
  assert.equal(
    tenantRegistry.requiresEncryptionKey(withoutCipher),
    false,
    'a deployment using envPrefix or the ORACLE_* defaults needs no key at all'
  );
});

test('a ciphertext that will not decrypt is reported by block name at startup', () => {
  // The failure this catches: a key that is SET but WRONG passes the "is it present?"
  // check, starts the service, and then fails every request with an opaque `bad
  // decrypt` that reaches the client as "An error has occurred." Attempting the
  // decryption at startup names the block instead.
  const encryptedWithAnotherKey = encryptString('Data Source=X;user id=U;password=P;', 'a-different-key');
  const registry = tenantRegistry.readTenantRegistry(
    writeConfig({
      databases: [
        {
          projectName: 'Elite Production Database',
          sources: ['A'],
          target: 'T',
          ...DB_DEFAULTS,
          connectionString: encryptedWithAnotherKey
        }
      ]
    })
  );

  assert.deepEqual(tenantRegistry.undecryptableBlocks(registry), ['Elite Production Database']);
});

test('a block whose ciphertext decrypts cleanly is not reported', () => {
  const registry = tenantRegistry.readTenantRegistry(
    writeConfig({
      databases: [
        {
          projectName: 'ok',
          sources: ['A'],
          target: 'T',
          ...DB_DEFAULTS,
          connectionString: encryptString('Data Source=X;user id=U;password=P;')
        }
      ]
    })
  );

  assert.deepEqual(tenantRegistry.undecryptableBlocks(registry), []);
});

test('"database" keeps the envPrefix credentials but gives the block its own schema and pool', () => {
  process.env.DB_SHARED_USER = 'u';
  process.env.DB_SHARED_PASSWORD = 'p';
  process.env.DB_SHARED_CONNECT_STRING = 'Server=h;Database=dev';
  const mysqlBlock = { companyNum: '101', procName: 'request_handler', dbType: 3, envPrefix: 'DB_SHARED' };
  const registry = tenantRegistry.readTenantRegistry(
    writeConfig({
      databases: [
        { ...mysqlBlock, projectName: 'dev', sources: ['App'], target: 'DEV' },
        { ...mysqlBlock, projectName: 'testing', sources: ['App'], target: 'TESTING', database: 'testing' }
      ]
    })
  );
  const dev = tenantRegistry.connectionFor(tenantRegistry.resolveTenant('App', 'DEV', registry));
  const testing = tenantRegistry.connectionFor(tenantRegistry.resolveTenant('App', 'TESTING', registry));

  assert.equal(dev.database, undefined);
  assert.equal(testing.database, 'testing');
  assert.equal(testing.user, dev.user);
  assert.equal(testing.password, dev.password);
  assert.notEqual(testing.poolKey, dev.poolKey);
});

test('"database" on a non-MySQL block is rejected', () => {
  const file = writeConfig({
    databases: [{ ...DB_DEFAULTS, projectName: 'ora', sources: ['App'], target: 'DBAPI', database: 'x' }]
  });
  assert.throws(() => tenantRegistry.readTenantRegistry(file), /"database" is only supported on a MySQL block/);
});

test('"passAppName" must be a boolean and is only allowed on a MySQL block', () => {
  const mysqlBlock = { companyNum: '101', procName: 'request_handler', dbType: 3, envPrefix: 'DB_SHARED' };
  const read = (extra) =>
    tenantRegistry.readTenantRegistry(
      writeConfig({ databases: [{ projectName: 'b', sources: ['App'], target: 'T', ...extra }] })
    );

  assert.equal(tenantRegistry.resolveTenant('App', 'T', read({ ...mysqlBlock, passAppName: true })).passAppName, true);
  assert.equal(tenantRegistry.resolveTenant('App', 'T', read(mysqlBlock)).passAppName, false);
  assert.throws(() => read({ ...mysqlBlock, passAppName: 'yes' }), /"passAppName" must be true or false/);
  assert.throws(() => read({ ...DB_DEFAULTS, passAppName: true }), /"passAppName" is only supported on a MySQL block/);
});
