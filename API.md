# Gatekeeper API

The Gatekeeper is an HTTP service that executes **database actions** (stored-procedure
operations) for client applications. It holds no business logic: it routes each request to
the right database, passes it to that database's action handler, and returns the handler's
answer.

**Gatekeeper URL:** `https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest`

**You need two files:**

| File | What it tells you |
|---|---|
| `API.md` (this file) | How every request and response is structured — the same for every action |
| `API_ACTIONS.md` | Your environment's values and the list of actions: action codes, purpose, parameters and returned columns |

Placeholders are written `<LIKE_THIS>`. Every value belongs to one category:

| Category | Meaning | Where the value comes from |
|---|---|---|
| **FIXED** | Same in every request, every environment | This file |
| **ENV** | Constant for your environment | `API_ACTIONS.md` → Environment |
| **ACTION** | Depends on which action you run | `API_ACTIONS.md` → the action's entry |
| **REQUEST** | Changes on every call | User input, the device, or an earlier response |

---

## 1. Endpoint

| | |
|---|---|
| URL | `https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest` — use exactly as written |
| Method | `POST` |
| Headers | `Content-Type: application/json`. Do not send `Accept: application/xml` |
| Status | Always **200** for handled outcomes, including failures — read the body to know the result |

`GET https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest` returns `["Welcome to DB API"]` (connectivity check).

---

## 2. Request structure

```
Request body
├── ActionCode            which action to run
├── ViewName              the context the action runs in
├── ClientIP              the end user's IP address
├── JsonReq
│   ├── JHeader           who is calling and where the request goes
│   ├── JMetaData         always {} in requests
│   └── JData             the action's input parameters
└── Notes                 free text
```

```jsonc
{
  "ActionCode": "<ACTION_CODE>",
  "ViewName":   "<VIEW_NAME>",
  "ClientIP":   "<CLIENT_IP>",
  "JsonReq": {
    "JHeader": {
      "Source":      "<SOURCE>",
      "Target":      "<TARGET>",
      "APILogin":    "<API_LOGIN>",
      "APIPassword": "<API_PASSWORD>"
      // + the other JHeader fields your environment requires (section 2.2)
    },
    "JMetaData": {},
    "JData": {
      "<PARAMETER_KEY>": "<VALUE>"
      // + every parameter the action lists (section 2.4)
    }
  },
  "Notes": ""
}
```

All member names are **case-sensitive** and must be spelled exactly as shown.

### 2.1 Top-level members

All five are **required**. If one is missing the Gatekeeper answers
`Object reference not set to an instance of an object.`

| Key | Type | Category | Purpose | Value |
|---|---|---|---|---|
| `ActionCode` | string | ACTION | Names the database action to execute. The database decides what to do based on this value | The action code from `API_ACTIONS.md`, copied exactly, e.g. `S.ORDER.LIST` |
| `ViewName` | string | ACTION | The screen or context the action is called from. Some actions behave differently per view | The action's `ViewName` in `API_ACTIONS.md`, or the environment default |
| `ClientIP` | string | REQUEST | The end user's public IP address, recorded by the database for auditing | e.g. `"198.51.100.7"`. Use `"0.0.0.0"` if unknown |
| `JsonReq` | object | — | Container for `JHeader`, `JMetaData` and `JData`. Passed to the database as one object | See 2.2–2.4 |
| `Notes` | string | FIXED | Free-text comment stored with the request. Not used to process it | `""` |

### 2.2 JHeader — who is calling and where the request goes

`JHeader` describes the request, not the data. The Gatekeeper reads `Source`, `Target` and
the credentials from it; the database receives the whole object. Its shape is the same for
every action — only `ActionCode`, `ViewName` and the device/location values change.

| Key | Type | Category | Required by | Purpose | Value |
|---|---|---|---|---|---|
| `Source` | string | ENV | **Gatekeeper** | Identifies the calling application | From `API_ACTIONS.md` |
| `Target` | string | ENV | **Gatekeeper** | Identifies the database. `Source` + `Target` together choose which database receives the request | From `API_ACTIONS.md` |
| `APILogin` | string | ENV | Gatekeeper, when the environment uses credentials | API user name | From `API_ACTIONS.md` |
| `APIPassword` | string | ENV (secret) | Gatekeeper, when the environment uses credentials | API password | From a secure config / environment variable. Never in client-side code |
| `Client` | string | ENV | Database | Organisation or company name | From `API_ACTIONS.md` |
| `ActionCode` | string | ACTION | Database | Copy of the top-level `ActionCode` | Must be identical to the top-level value |
| `ViewName` | string | ACTION | Database | Copy of the top-level `ViewName` | Must be identical to the top-level value |
| `ClientVersion` | string | ENV | Database | Version of the calling application | From `API_ACTIONS.md` |
| `APIVersion` | string | ENV | Database | Version of the API contract the caller uses | From `API_ACTIONS.md` |
| `DeviceType` | string | ENV / REQUEST | Database | Platform of the caller, e.g. `Apple`, `Android`, `Web`, `Server` | Per client |
| `DeviceInfo` | string | REQUEST | Database | Device model | `""` for server callers |
| `DeviceID` | string | REQUEST | Database | Unique device identifier | `""` for server callers |
| `RequestedURL` | string | ENV | Database | Legacy field | From `API_ACTIONS.md` |
| `Debug` | string | ENV | Database | Debug flag | `"false"` |
| `GPSLatitude` / `GPSLongitude` | string | REQUEST | Database | Caller's location, decimal degrees | e.g. `"40.78200"` / `"-73.97783"` |
| `GPSSpeed` / `GPSBearing` | string | REQUEST | Database | Caller's speed and heading | Usually `""` |

Rules:
- `Source` and `Target` are mandatory. Without them, or with a pair the Gatekeeper doesn't
  know, the request is refused — there is no default database.
- Send every field `API_ACTIONS.md` marks as required for your environment, with the exact
  name and casing. Send each field **once** (not `ViewName` and `viewName`).
- All values are strings.

### 2.3 JMetaData — column descriptions (responses only)

| In a request | In a response |
|---|---|
| Always an empty object: `"JMetaData": {}`. FIXED. Include it even though it is empty | Contains `Headings`: the list of column names for the data in `JData`. See section 3.2 |

### 2.4 JData — the action's input parameters

`JData` is the payload: the input values the database action needs. Each **key** is the name of
one parameter of the action; each **value** is the argument for that parameter. Which keys an
action takes is listed in its `API_ACTIONS.md` entry — `JData` is different for every action.

```jsonc
"JData": {
  "p_TENANT_NUM": "100",          // ENV constant      — the same in every action that uses it
  "p_USERID":     "5001",         // REQUEST           — taken from an earlier response (login)
  "p_STATUS":     "OPEN",         // ACTION            — one of the action's allowed values
  "p_FROM_DATE":  "12/01/2026"    // REQUEST           — user input, in the specified format
}
```

**Key naming.** Keys follow the pattern `p_<OBJECT>_<FIELD>`: `p_` marks a parameter, `<OBJECT>`
is a short prefix for the record type (e.g. `ORD` for order), and `<FIELD>` is the column. Copy
keys exactly from `API_ACTIONS.md`; never build them yourself.

**Rules**

| Rule | Why |
|---|---|
| Flat object: one level of `"key": "value"`, no nested objects or arrays | The database reads each key as a single parameter |
| **Every value is a string** — numbers, dates and flags too (`"42"`, `"Y"`) | Parameters are passed as text |
| Send **every** key listed for the action. Use `""` when you have no value | A missing key changes what the database receives and can make the action fail |
| Never send `null` | Same as above — send `""` |
| Use the format the action specifies (dates, flags `Y`/`N`, allowed values) | The database validates formats |
| Do not add keys the action doesn't list | Unknown keys are not part of the action |

---

## 3. Response structure

### 3.1 Reading the body

The body is the database's JSON **encoded as a JSON string**. Parse it **twice**:

```js
let data = await res.json();             // 1st parse → a string
if (typeof data === "string") {
  try { data = JSON.parse(data); }       // 2nd parse → the response object
  catch { /* still plain text: a Gatekeeper error — section 4 */ }
}
```

The response object has the same three parts as the request:

```jsonc
{
  "JHeader":   { "ActionCode": 0, "Message": "" },   // the result
  "JMetaData": { "Headings": [ ... ] },              // column names
  "JData":     [ [ ... ], [ ... ] ]                  // rows of values
}
```

| Key | Purpose | Value |
|---|---|---|
| `JHeader.ActionCode` | **Result code** of the action (in a response it is *not* the action you sent) | `0` = success. Any other value = the action failed. Can be a number or a string — compare with `== 0` |
| `JHeader.Message` | Reason for a failure, written for end users | Text; usually `""` on success |
| `JMetaData.Headings` | Names (and descriptions) of the columns in `JData` | Array, one entry per column — see 3.2 |
| `JData` | The returned data | Array of rows — see 3.2 |

Some databases reply in camelCase instead: `jHeader.responseCode` (result code),
`jHeader.message`, `jMetaData`, and `jData` as a plain object of `"key": "value"` pairs (no
Headings to map). `API_ACTIONS.md` states which style your environment uses; you can also tell
by whether the response has `JHeader` or `jHeader`.

### 3.2 Mapping JMetaData.Headings to JData

**Where the headings come from.** The database sends the headings **in every successful
response**, inside `JMetaData.Headings`. They are not sent in the request and not stored in
the Gatekeeper. Each action's entry in `API_ACTIONS.md` lists the columns it returns so you
know what to expect, but always read the actual names from the response you receive.

**What they are.** `JData` holds values without names: each row is an array of values. 
`Headings` is the list of names for those values, **in the same order**. The value at position
*i* of a row belongs to the heading at position *i*.

```
JMetaData.Headings:  [ heading 0 ,  heading 1 ,  heading 2  ]
                           │            │            │
JData row 0:         [  value 0   ,  value 1   ,  value 2   ]
JData row 1:         [  value 0   ,  value 1   ,  value 2   ]
```

**What a heading contains.** Each heading is normally an array. Only **position 0, the column
key**, is needed to map data; the rest describes the column.

| Position | Field | Purpose |
|---|---|---|
| 0 | `key` | **Column name.** Use this as the field name when mapping |
| 1 | `displayName` | Label for showing the column to users |
| 2 | `type` | Column type |
| 3 | `defaultValue` | Default value |
| 4 | `visibility` | Whether the column is meant to be shown |
| 5 | `dataType` | Data type of the value |
| 6 | `required` | Whether the value is required |
| 7 | `minLength` | Minimum length |
| 8 | `maxLength` | Maximum length |
| 9 | `description` | Description of the column |

A heading may also arrive as a plain string (`"p_ORD_ID"`) — that string is the key — or as an
object (`{"key": "p_ORD_ID", ...}`) — use its `key` (or `name`).

**Step by step**

1. Check `JHeader.ActionCode == 0`. Only map data from a successful response.
2. Build the list of column keys: for each entry in `JMetaData.Headings`, take position 0 (or
   the string itself, or the object's `key`).
3. Find the rows in `JData`:
   - an array of arrays → each inner array is one row (the usual case);
   - a single flat array of values → it is one row;
   - an object → it is already one row with named fields;
   - empty (`[]` or `{}`) → no rows; still a success.
4. For each row, pair the value at position *i* with column key *i*.
5. Use the result as a list of objects.

**Worked example** — an action that returns two orders:

```json
{
  "JHeader":   { "ActionCode": 0, "Message": "" },
  "JMetaData": { "Headings": [
      ["p_ORD_ID",     "Order No.", "text"],
      ["p_ORD_STATUS", "Status",    "text"],
      ["p_ORD_TOTAL",  "Total",     "number"]
  ] },
  "JData": [
      ["9134", "OPEN",   "42.50"],
      ["9135", "CLOSED", "18.00"]
  ]
}
```

| | Heading 0 → `p_ORD_ID` | Heading 1 → `p_ORD_STATUS` | Heading 2 → `p_ORD_TOTAL` |
|---|---|---|---|
| Row 0 | `9134` | `OPEN` | `42.50` |
| Row 1 | `9135` | `CLOSED` | `18.00` |

Result:

```json
[
  { "p_ORD_ID": "9134", "p_ORD_STATUS": "OPEN",   "p_ORD_TOTAL": "42.50" },
  { "p_ORD_ID": "9135", "p_ORD_STATUS": "CLOSED", "p_ORD_TOTAL": "18.00" }
]
```

**Code**

```js
function rowsOf(response) {
  const meta = response.JMetaData ?? response.jMetaData ?? {};
  const keys = (meta.Headings || []).map((h) =>
    Array.isArray(h) ? h[0] : typeof h === "string" ? h : h.key ?? h.name);   // step 2

  let rows = response.JData ?? response.jData;                                // step 3
  if (rows == null) return [];
  if (!Array.isArray(rows)) return [rows];                                    // object = one row
  if (rows.length && rows.every((c) => c === null || typeof c !== "object"))
    rows = [rows];                                                            // flat array = one row

  return rows.map((row) => Array.isArray(row)
    ? Object.fromEntries(keys.map((key, i) => [key, row[i]]))                 // step 4
    : row);
}
```

**Using returned values in the next request.** A returned column name and the `JData` key that
takes its value in a later action can be spelled differently (e.g. response `p_USER_ID` →
request `p_USERID`). `API_ACTIONS.md` lists these mappings; never assume the names match.

---

## 4. Errors

| Kind | How to recognise it | What to do |
|---|---|---|
| **Gatekeeper error** | The body is still plain text after two parses | Fix the request (table below). It never reached the database |
| **Action failure** | `JHeader.ActionCode` ≠ 0 | Show `JHeader.Message` to the user. Don't retry — fix the input |
| **Transport failure** | No response, timeout, or a status other than 200 | Retry read actions (up to 3, with increasing delay). For write actions, check whether the change happened before retrying |

| Gatekeeper message begins with | Fix |
|---|---|
| `Access Denied. This request is missing the JsonReq.JHeader values Source and Target` | Add `Source` and `Target` under `JsonReq.JHeader` |
| `Access Denied. The Source and Target in this request do not match` | Use the `Source`/`Target` from `API_ACTIONS.md` |
| `Access Denied. … incorrect login/password.` | Fix `APILogin` / `APIPassword` |
| `Access Denied. … your IP is blacklisted.` | Contact the environment owner |
| `Object reference not set to an instance of an object.` | A required top-level member is missing (2.1) |
| `Unexpected …` (JSON parser text) | The body is not valid JSON |
| `Database error.` | Database unreachable or the action crashed — retry later, report if it persists |
| `An error has occurred.` | Unexpected fault — retry once, then report |

---

## 5. Executing an action

1. **Find the action** in `API_ACTIONS.md` by its purpose. Use only listed action codes, copied
   exactly.
2. **Run its prerequisites first**, e.g. a login action that returns the user's identity keys,
   or a list action that returns the record ID you need.
3. **Build `JData`** with every parameter the action lists, taking each value from the source
   its entry gives (environment constant, earlier response, or user input).
4. **Fill the request** (section 2) with the environment values and the action's `ActionCode`
   and `ViewName`, and `POST` it.
5. **Read the response** (section 3): parse twice, check the result code, map Headings to
   rows. Handle errors as in section 4.
6. **Keep** any returned values that later actions need.

**Action code convention:** `S.` read · `A.` create · `U.` update · `D.` delete. Only `S.`
actions are safe to retry automatically.

**Safety:** run actions that change data only when the user asked for that change. Never put
`APIPassword` in browser or client-side code — call the Gatekeeper from a server.

---

## 6. Complete example

Hypothetical action `S.ORDER.LIST` from `API_ACTIONS.md`: parameters `p_TENANT_NUM` (ENV),
`p_USERID` (from login), `p_STATUS` (`OPEN` or `CLOSED`).

```jsonc
// POST https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest
// Content-Type: application/json
{
  "ActionCode": "S.ORDER.LIST",               // ACTION
  "ViewName": "MAIN",                         // ACTION (environment default)
  "ClientIP": "198.51.100.7",                 // REQUEST
  "JsonReq": {
    "JHeader": {
      "Source": "ExampleApp",                 // ENV
      "Target": "EXAMPLEDB",                  // ENV
      "APILogin": "api-user",                 // ENV
      "APIPassword": "<API_PASSWORD>",        // ENV secret
      "Client": "EXAMPLECO",                  // ENV
      "ActionCode": "S.ORDER.LIST",           // ACTION — copy of top level
      "ViewName": "MAIN"                      // ACTION — copy of top level
    },
    "JMetaData": {},                          // FIXED
    "JData": {
      "p_TENANT_NUM": "100",                  // ENV constant
      "p_USERID": "5001",                     // REQUEST — from the login response p_USER_ID
      "p_STATUS": "OPEN"                      // REQUEST — allowed value
    }
  },
  "Notes": ""                                 // FIXED
}
```

Response body (a JSON string):

```
"{\"JHeader\":{\"ActionCode\":0,\"Message\":\"\"},\"JMetaData\":{\"Headings\":[[\"p_ORD_ID\",\"Order No.\"],[\"p_ORD_TOTAL\",\"Total\"]]},\"JData\":[[\"9134\",\"42.50\"]]}"
```

After two parses and `rowsOf`: `[{ "p_ORD_ID": "9134", "p_ORD_TOTAL": "42.50" }]`.

---

## 7. Checklist

- [ ] `POST` to `https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest`, `Content-Type: application/json`
- [ ] All five top-level members: `ActionCode`, `ViewName`, `ClientIP`, `JsonReq`, `Notes`
- [ ] `JHeader` has `Source`, `Target`, and every field `API_ACTIONS.md` requires; copies match the top level
- [ ] `JMetaData` is `{}`
- [ ] `JData` has every parameter the action lists — strings only, `""` for blanks, no `null`, no extras
- [ ] Response parsed twice; success only when `JHeader.ActionCode == 0`
- [ ] Rows mapped by position: `Headings[i]` ↔ `row[i]`
- [ ] Write actions are not retried blindly
