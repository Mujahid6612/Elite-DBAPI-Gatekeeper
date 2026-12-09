# Gatekeeper API

The Gatekeeper is an HTTP service that executes **database actions** (stored-procedure
operations) for client applications. It holds no business logic: it routes each request to
the right database, passes it to that database's action handler, and returns the handler's
answer.

**Gatekeeper URL:** `https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest`

**This file has two parts:**

| Part                           | Sections | What it tells you                                                                                         |
| ------------------------------ | -------- | --------------------------------------------------------------------------------------------------------- |
| **A. Protocol**                | 1–6      | How every request and response is structured — the same for every action                                  |
| **B. Environment and actions** | 7–10     | Your environment's values and the list of actions: action codes, purpose, parameters and returned columns |

Placeholders are written `<LIKE_THIS>`. Every value belongs to one category:

| Category    | Meaning                                  | Where the value comes from                     |
| ----------- | ---------------------------------------- | ---------------------------------------------- |
| **FIXED**   | Same in every request, every environment | This file                                      |
| **ENV**     | Constant for your environment            | Section 7 (Environment)                        |
| **ACTION**  | Depends on which action you run          | Section 10 (the action's entry)                |
| **REQUEST** | Changes on every call                    | User input, the device, or an earlier response |

---

# Part A — Protocol

## 1. Endpoint

|         |                                                                                            |
| ------- | ------------------------------------------------------------------------------------------ |
| URL     | `https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest` — use exactly as written  |
| Method  | `POST`                                                                                     |
| Headers | `Content-Type: application/json`. Do not send `Accept: application/xml`                    |
| Status  | Always **200** for handled outcomes, including failures — read the body to know the result |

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
  "ViewName": "<VIEW_NAME>",
  "ClientIP": "<CLIENT_IP>",
  "JsonReq": {
    "JHeader": {
      "Source": "<SOURCE>",
      "Target": "<TARGET>",
      "APILogin": "<API_LOGIN>",
      "APIPassword": "<API_PASSWORD>",
      // + the other JHeader fields your environment requires (section 2.2)
    },
    "JMetaData": {},
    "JData": {
      "<PARAMETER_KEY>": "<VALUE>",
      // + every parameter the action lists (section 2.4)
    },
  },
  "Notes": "",
}
```

All member names are **case-sensitive** and must be spelled exactly as shown.

### 2.1 Top-level members

All five are **required**. If one is missing the Gatekeeper answers
`Object reference not set to an instance of an object.`

| Key          | Type   | Category | Purpose                                                                                   | Value                                                                   |
| ------------ | ------ | -------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ActionCode` | string | ACTION   | Names the database action to execute. The database decides what to do based on this value | The action code from section 9, copied exactly, e.g. `S.ORDER.LIST`     |
| `ViewName`   | string | ACTION   | The screen or context the action is called from. Some actions behave differently per view | The action's `ViewName` in section 10, or the environment default (7.1) |
| `ClientIP`   | string | REQUEST  | The end user's public IP address, recorded by the database for auditing                   | e.g. `"198.51.100.7"`. Use `"0.0.0.0"` if unknown                       |
| `JsonReq`    | object | —        | Container for `JHeader`, `JMetaData` and `JData`. Passed to the database as one object    | See 2.2–2.4                                                             |
| `Notes`      | string | FIXED    | Free-text comment stored with the request. Not used to process it                         | `""`                                                                    |

Optional: `AppName` (string, ENV) — the calling application, for environments whose database
checks it (section 7.1). Leave it out where the environment doesn't use it.

### 2.2 JHeader — who is calling and where the request goes

`JHeader` describes the request, not the data. The Gatekeeper reads `Source`, `Target` and
the credentials from it; the database receives the whole object. Its shape is the same for
every action — only `ActionCode`, `ViewName` and the device/location values change.

| Key                            | Type   | Category      | Required by                                       | Purpose                                                                                          | Value                                                                  |
| ------------------------------ | ------ | ------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `Source`                       | string | ENV           | **Gatekeeper**                                    | Identifies the calling application                                                               | Section 7.1                                                            |
| `Target`                       | string | ENV           | **Gatekeeper**                                    | Identifies the database. `Source` + `Target` together choose which database receives the request | Section 7.1                                                            |
| `APILogin`                     | string | ENV           | Gatekeeper, when the environment uses credentials | API user name                                                                                    | Section 7.1                                                            |
| `APIPassword`                  | string | ENV (secret)  | Gatekeeper, when the environment uses credentials | API password                                                                                     | From a secure config / environment variable. Never in client-side code |
| `Client`                       | string | ENV           | Database                                          | Organisation or company name                                                                     | Section 7.2                                                            |
| `ActionCode`                   | string | ACTION        | Database                                          | Copy of the top-level `ActionCode`                                                               | Must be identical to the top-level value                               |
| `ViewName`                     | string | ACTION        | Database                                          | Copy of the top-level `ViewName`                                                                 | Must be identical to the top-level value                               |
| `ClientVersion`                | string | ENV           | Database                                          | Version of the calling application                                                               | Section 7.2                                                            |
| `APIVersion`                   | string | ENV           | Database                                          | Version of the API contract the caller uses                                                      | Section 7.2                                                            |
| `DeviceType`                   | string | ENV / REQUEST | Database                                          | Platform of the caller, e.g. `Apple`, `Android`, `Web`, `Server`                                 | Per client                                                             |
| `DeviceInfo`                   | string | REQUEST       | Database                                          | Device model                                                                                     | `""` for server callers                                                |
| `DeviceID`                     | string | REQUEST       | Database                                          | Unique device identifier                                                                         | `""` for server callers                                                |
| `RequestedURL`                 | string | ENV           | Database                                          | Legacy field                                                                                     | Section 7.2                                                            |
| `Debug`                        | string | ENV           | Database                                          | Debug flag                                                                                       | `"false"`                                                              |
| `GPSLatitude` / `GPSLongitude` | string | REQUEST       | Database                                          | Caller's location, decimal degrees                                                               | e.g. `"40.78200"` / `"-73.97783"`                                      |
| `GPSSpeed` / `GPSBearing`      | string | REQUEST       | Database                                          | Caller's speed and heading                                                                       | Usually `""`                                                           |

camelCase environments check the caller in the database instead of with `APILogin` /
`APIPassword`, and spell the header fields in camelCase. Their usual fields:

| Key                                                                                          | Type   | Category      | Purpose                                                                              |
| -------------------------------------------------------------------------------------------- | ------ | ------------- | ------------------------------------------------------------------------------------ |
| `accessToken` / `accessKey`                                                                  | string | ENV           | The environment's access pair, checked by the database (`responseCode` 3 when wrong) |
| `client`                                                                                     | string | ENV           | The calling application, e.g. an app name the database checks for some action groups |
| `clientIP`                                                                                   | string | ENV / REQUEST | Same value as the top-level `ClientIP`                                               |
| `deviceType`, `deviceInfo`, `deviceID`, `clientVersion`, `viewName`, `requestedURL`, `debug` | string | as above      | Same meaning as the PascalCase fields above                                          |

Rules:

- `Source` and `Target` are mandatory. Without them, or with a pair the Gatekeeper doesn't
  know, the request is refused — there is no default database.
- Send every field section 7.2 marks as required for your environment, with the exact
  name and casing. Send each field **once** (not `ViewName` and `viewName`).
- All values are strings.

### 2.3 JMetaData — column descriptions and paging

Databases answer in one of two **response styles** (section 3): **PascalCase** (`JHeader` /
`JMetaData.Headings` / `JData` rows) or **camelCase** (`jHeader` / `jData` object). Section 7.1
states which one your environment uses. `JMetaData` means something different in each.

| Style      | In a request                                                                                                                              | In a response                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| PascalCase | Always an empty object: `"JMetaData": {}`. FIXED. Include it even though it is empty                                                      | Contains `Headings`: the list of column names for the data in `JData`. See section 3.2 |
| camelCase  | `{}`, or paging for list actions: `"P_PAGE"` and `"P_LIMIT"` as strings (e.g. `{"P_PAGE": "1", "P_LIMIT": "10"}`). Always include the key | `jMetaData`: not used (usually `{}`). See section 3.3                                  |

### 2.4 JData — the action's input parameters

`JData` is the payload: the input values the database action needs. Each **key** is the name of
one parameter of the action; each **value** is the argument for that parameter. Which keys an
action takes is listed in its entry in section 10 — `JData` is different for every action.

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
keys exactly from section 10; never build them yourself.

**Rules — PascalCase environments**

| Rule                                                                       | Why                                                                           |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Flat object: one level of `"key": "value"`, no nested objects or arrays    | The database reads each key as a single parameter                             |
| **Every value is a string** — numbers, dates and flags too (`"42"`, `"Y"`) | Parameters are passed as text                                                 |
| Send **every** key listed for the action. Use `""` when you have no value  | A missing key changes what the database receives and can make the action fail |
| Never send `null`                                                          | Same as above — send `""`                                                     |
| Use the format the action specifies (dates, flags `Y`/`N`, allowed values) | The database validates formats                                                |
| Do not add keys the action doesn't list                                    | Unknown keys are not part of the action                                       |

**Rules — camelCase environments**

The database receives `JData` as one JSON object and reads each key itself, so the rules differ:

| Rule                                                                                                                                                                                                                                                    | Why                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Keys are `P_<NAME>` in upper case (e.g. `P_LOGIN_ID`, `P_ORDER_ID`), plus `P_ACTION_CODE` = the top-level `ActionCode`                                                                                                                                  | The action reads keys by exact name                                        |
| Use the JSON type the action lists: strings by default, but a number, `true`/`false`, a list (`["TXN-1", "TXN-2"]`), a list of objects (`[{"transaction_id": "TXN-1", "notes": ""}]`) or an object (`{"userManagement": true}`) where the entry says so | Typed values are read as typed values                                      |
| Optional keys may be left out; required keys must be sent. A blank optional value can be `""`                                                                                                                                                           | The action decides what a missing key means (usually "no filter" / "keep") |
| Signed-in actions carry the session token as `P_USER_AUTH_TOKEN` (from the login response)                                                                                                                                                              | The database checks it inside the action                                   |
| Do not add keys the action doesn't list                                                                                                                                                                                                                 | Unknown keys are ignored at best                                           |

---

## 3. Response structure

### 3.1 Reading the body

The body is the database's JSON **encoded as a JSON string**. Parse it **twice**:

```js
let data = await res.json(); // 1st parse → a string
if (typeof data === 'string') {
  try {
    data = JSON.parse(data);
  } catch {
    // 2nd parse → the response object
    /* still plain text: a Gatekeeper error — section 4 */
  }
}
```

The response object has the same three parts as the request, in one of two styles. Section 7.1
states which style your environment uses; you can also tell by the first key: `JHeader`
(PascalCase) or `jHeader` (camelCase).

**PascalCase** — rows of values, named by headings (sections 3.1–3.2):

```jsonc
{
  "JHeader":   { "ActionCode": 0, "Message": "" },   // the result
  "JMetaData": { "Headings": [ ... ] },              // column names
  "JData":     [ [ ... ], [ ... ] ]                  // rows of values
}
```

| Key                  | Purpose                                                                       | Value                                                                                                 |
| -------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `JHeader.ActionCode` | **Result code** of the action (in a response it is _not_ the action you sent) | `0` = success. Any other value = the action failed. Can be a number or a string — compare with `== 0` |
| `JHeader.Message`    | Reason for a failure, written for end users                                   | Text; usually `""` on success                                                                         |
| `JMetaData.Headings` | Names (and descriptions) of the columns in `JData`                            | Array, one entry per column — see 3.2                                                                 |
| `JData`              | The returned data                                                             | Array of rows — see 3.2                                                                               |

**camelCase** — one named object (section 3.3):

```jsonc
{
  "jHeader":   { "responseCode": 0, "message": "Records fetched successfully" },  // the result
  "jMetaData": {},                                                               // not used
  "jData":     { "contents": { ... }, "total_count": 42 }                        // the data
}
```

| Key                       | Purpose                                         | Value                                                                   |
| ------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------- |
| `jHeader.responseCode`    | **Result code** of the action                   | Number. `0` = success; any other value = failure (section 4)            |
| `jHeader.message`         | Reason or confirmation, for logs and developers | A string, `null` or a list of strings                                   |
| `jData.contents`          | The main result                                 | An object (one record), a list (rows) or `{}` (nothing to return)       |
| Fields next to `contents` | Extra results of some actions                   | Listed per action in section 10 (e.g. `total_count`, `user_auth_token`) |
| `jMetaData`               | Not used                                        | Usually `{}`                                                            |

### 3.2 PascalCase: mapping JMetaData.Headings to JData

**Where the headings come from.** The database sends the headings **in every successful
response**, inside `JMetaData.Headings`. They are not sent in the request and not stored in
the Gatekeeper. Each action's entry in section 10 lists the columns it returns so you
know what to expect, but always read the actual names from the response you receive.

**What they are.** `JData` holds values without names: each row is an array of values.
`Headings` is the list of names for those values, **in the same order**. The value at position
_i_ of a row belongs to the heading at position _i_.

```
JMetaData.Headings:  [ heading 0 ,  heading 1 ,  heading 2  ]
                           │            │            │
JData row 0:         [  value 0   ,  value 1   ,  value 2   ]
JData row 1:         [  value 0   ,  value 1   ,  value 2   ]
```

**What a heading contains.** Each heading is normally an array. Only **position 0, the column
key**, is needed to map data; the rest describes the column.

| Position | Field          | Purpose                                                  |
| -------- | -------------- | -------------------------------------------------------- |
| 0        | `key`          | **Column name.** Use this as the field name when mapping |
| 1        | `displayName`  | Label for showing the column to users                    |
| 2        | `type`         | Column type                                              |
| 3        | `defaultValue` | Default value                                            |
| 4        | `visibility`   | Whether the column is meant to be shown                  |
| 5        | `dataType`     | Data type of the value                                   |
| 6        | `required`     | Whether the value is required                            |
| 7        | `minLength`    | Minimum length                                           |
| 8        | `maxLength`    | Maximum length                                           |
| 9        | `description`  | Description of the column                                |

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
4. For each row, pair the value at position _i_ with column key _i_.
5. Use the result as a list of objects.

**Worked example** — an action that returns two orders:

```json
{
  "JHeader": { "ActionCode": 0, "Message": "" },
  "JMetaData": {
    "Headings": [
      ["p_ORD_ID", "Order No.", "text"],
      ["p_ORD_STATUS", "Status", "text"],
      ["p_ORD_TOTAL", "Total", "number"]
    ]
  },
  "JData": [
    ["9134", "OPEN", "42.50"],
    ["9135", "CLOSED", "18.00"]
  ]
}
```

|       | Heading 0 → `p_ORD_ID` | Heading 1 → `p_ORD_STATUS` | Heading 2 → `p_ORD_TOTAL` |
| ----- | ---------------------- | -------------------------- | ------------------------- |
| Row 0 | `9134`                 | `OPEN`                     | `42.50`                   |
| Row 1 | `9135`                 | `CLOSED`                   | `18.00`                   |

Result:

```json
[
  { "p_ORD_ID": "9134", "p_ORD_STATUS": "OPEN", "p_ORD_TOTAL": "42.50" },
  { "p_ORD_ID": "9135", "p_ORD_STATUS": "CLOSED", "p_ORD_TOTAL": "18.00" }
]
```

**Code**

```js
function rowsOf(response) {
  const meta = response.JMetaData ?? response.jMetaData ?? {};
  const keys = (meta.Headings || []).map((h) =>
    Array.isArray(h) ? h[0] : typeof h === 'string' ? h : (h.key ?? h.name),
  ); // step 2

  let rows = response.JData ?? response.jData; // step 3
  if (rows == null) return [];
  if (!Array.isArray(rows)) return [rows]; // object = one row
  if (rows.length && rows.every((c) => c === null || typeof c !== 'object')) rows = [rows]; // flat array = one row

  return rows.map((row) =>
    Array.isArray(row)
      ? Object.fromEntries(keys.map((key, i) => [key, row[i]])) // step 4
      : row,
  );
}
```

**Using returned values in the next request.** A returned column name and the `JData` key that
takes its value in a later action can be spelled differently (e.g. response `p_USER_ID` →
request `p_USERID`). Section 8.1 lists these mappings; never assume the names match.

### 3.3 camelCase: reading jData

There are no headings to map: every value already has its name.

**Step by step**

1. Check `jHeader.responseCode === 0`. On any other value, handle it as in section 4 — `jData`
   can still carry details (e.g. `is_valid`, `missing_steps`), but never treat it as a result.
2. Read `jData.contents`:
   - an **object** → one record (a details screen, a summary, a form's options);
   - a **list** → rows (a list screen). An empty list `[]` is a success with no rows;
   - **`{}`** → the action returns nothing (a write that only confirms).
3. Read the fields **next to** `contents` that the action lists in section 10. Common ones:

| Field                                                      | Meaning                                                                                                                                      |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `total_count`                                              | Number of rows matching the filters, across all pages. More pages exist while `page × limit < total_count`                                   |
| `generated_at`, `is_truncated`                             | When a list or export was built; `true` when an export was capped                                                                            |
| `user_auth_token`, `user_session_id`, `session_expires_at` | The session a login opens. Send `user_auth_token` as `P_USER_AUTH_TOKEN` in signed-in actions. `session_expires_at` is `YYYY-MM-DD HH:MM:SS` |
| `is_valid`                                                 | `0` next to a failure: the session token is invalid or expired — sign in again                                                               |
| Action-specific fields                                     | e.g. `login_ref`, `posted_ids`, `order_status`, `missing_steps` — see the action's entry                                                     |

4. Values keep their JSON type: numbers, `true`/`false`, `null`, nested objects and lists.
   Dates are text, `YYYY-MM-DD` or `YYYY-MM-DD HH:MM:SS`.

**Worked example** — a paged list action:

```json
{
  "jHeader": { "responseCode": 0, "message": "Records fetched successfully" },
  "jMetaData": {},
  "jData": {
    "contents": [
      { "id": 4, "sku": "P-GOLD-50G", "name": "24K Gold Bar 50g", "stock": 1, "status": "active" },
      {
        "id": 6,
        "sku": "DEMO-GLD-CHAIN-5G",
        "name": "Demo Gold Chain 5g",
        "stock": 2,
        "status": "active"
      }
    ],
    "total_count": 8
  }
}
```

Result: two rows (`contents`), and 8 matching rows in total (`total_count`).

**Code**

```js
// Call only after step 1 (responseCode === 0).
function resultOf(response) {
  const { contents, ...extra } = response.jData ?? {};
  return { contents, extra }; // extra = the fields next to contents (total_count, user_auth_token, …)
}
```

### 3.4 Telling the styles apart in code

```js
function readResponse(response) {
  if (response.JHeader) {
    // PascalCase, 3.2
    const ok = response.JHeader.ActionCode == 0;
    return { ok, rows: ok ? rowsOf(response) : [] };
  }
  if (response.jHeader) {
    // camelCase, 3.3
    const ok = response.jHeader.responseCode === 0;
    return { ok, code: response.jHeader.responseCode, ...(ok ? resultOf(response) : {}) };
  }
  throw new Error('Not a database response'); // section 4
}
```

---

## 4. Errors

| Kind                            | How to recognise it                              | What to do                                                                                                                |
| ------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| **Gatekeeper error**            | The body is still plain text after two parses    | Fix the request (table below). It never reached the database                                                              |
| **Action failure (PascalCase)** | `JHeader.ActionCode` ≠ 0                         | Show `JHeader.Message` to the user. Don't retry — fix the input                                                           |
| **Action failure (camelCase)**  | `jHeader.responseCode` ≠ 0                       | Handle by code (table below). Don't retry — fix the input                                                                 |
| **Transport failure**           | No response, timeout, or a status other than 200 | Retry read actions (up to 3, with increasing delay). For write actions, check whether the change happened before retrying |

**camelCase result codes**

| `responseCode` | Meaning                                                                                                                                                                        | What to do                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `0`            | Success                                                                                                                                                                        | Read `jData` (section 3.3)                                                                                                    |
| `1`            | The action refused the request: invalid input, not found, duplicate, not allowed, or wrong state. With `jData.is_valid: 0` next to it: the session token is invalid or expired | Fix the input, or sign in again when `is_valid` is `0`. Whether to show `jHeader.message` to end users is the client's choice |
| `2`            | The request is not valid JSON                                                                                                                                                  | Fix the request                                                                                                               |
| `3`            | The access credentials in `JHeader` (`accessToken` / `accessKey`, app name) were refused                                                                                       | Fix the environment values (section 7)                                                                                        |
| `4`            | Unknown action code                                                                                                                                                            | Use a code from section 9                                                                                                     |

| Gatekeeper message begins with                                                        | Fix                                                                             |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `Access Denied. This request is missing the JsonReq.JHeader values Source and Target` | Add `Source` and `Target` under `JsonReq.JHeader`                               |
| `Access Denied. The Source and Target in this request do not match`                   | Use the `Source`/`Target` from section 7.1                                      |
| `Access Denied. … incorrect login/password.`                                          | Fix `APILogin` / `APIPassword`                                                  |
| `Access Denied. … your IP is blacklisted.`                                            | Contact the environment owner                                                   |
| `Object reference not set to an instance of an object.`                               | A required top-level member is missing (2.1)                                    |
| `Unexpected …` (JSON parser text)                                                     | The body is not valid JSON                                                      |
| `Database error.`                                                                     | Database unreachable or the action crashed — retry later, report if it persists |
| `An error has occurred.`                                                              | Unexpected fault — retry once, then report                                      |

---

## 5. Executing an action

1. **Find the action** in the index (section 9) by its purpose. Use only listed action codes, copied
   exactly.
2. **Run its prerequisites first**, e.g. a login action that returns the user's identity keys,
   or a list action that returns the record ID you need.
3. **Build `JData`** with every parameter the action lists, taking each value from the source
   its entry gives (environment constant, earlier response, or user input).
4. **Fill the request** (section 2) with the environment values and the action's `ActionCode`
   and `ViewName`, and `POST` it.
5. **Read the response** (section 3): parse twice, check the result code, then map Headings to
   rows (PascalCase, 3.2) or read `jData.contents` and the fields next to it (camelCase, 3.3).
   Handle errors as in section 4.
6. **Keep** any returned values that later actions need.

**Action code convention:** `S.` read · `A.` create · `U.` update · `D.` delete. Only `S.`
actions are safe to retry automatically.

**Safety:** run actions that change data only when the user asked for that change. Never put
`APIPassword` in browser or client-side code — call the Gatekeeper from a server.

---

## 6. Complete example

Hypothetical action `S.ORDER.LIST` (the example entry in section 10): parameters `p_TENANT_NUM` (ENV),
`p_USERID` (from login), `p_STATUS` (`OPEN` or `CLOSED`).

```jsonc
// POST https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest
// Content-Type: application/json
{
  "ActionCode": "S.ORDER.LIST", // ACTION
  "ViewName": "MAIN", // ACTION (environment default)
  "ClientIP": "198.51.100.7", // REQUEST
  "JsonReq": {
    "JHeader": {
      "Source": "ExampleApp", // ENV
      "Target": "EXAMPLEDB", // ENV
      "APILogin": "api-user", // ENV
      "APIPassword": "<API_PASSWORD>", // ENV secret
      "Client": "EXAMPLECO", // ENV
      "ActionCode": "S.ORDER.LIST", // ACTION — copy of top level
      "ViewName": "MAIN", // ACTION — copy of top level
    },
    "JMetaData": {}, // FIXED
    "JData": {
      "p_TENANT_NUM": "100", // ENV constant
      "p_USERID": "5001", // REQUEST — from the login response p_USER_ID
      "p_STATUS": "OPEN", // REQUEST — allowed value
    },
  },
  "Notes": "", // FIXED
}
```

Response body (a JSON string):

```
"{\"JHeader\":{\"ActionCode\":0,\"Message\":\"\"},\"JMetaData\":{\"Headings\":[[\"p_ORD_ID\",\"Order No.\"],[\"p_ORD_TOTAL\",\"Total\"]]},\"JData\":[[\"9134\",\"42.50\"]]}"
```

After two parses and `rowsOf`: `[{ "p_ORD_ID": "9134", "p_ORD_TOTAL": "42.50" }]`.

---

# Part B — Environment and actions

This part lists **this environment's values** and **every action it supports**. Part A says
how to use them.

> **How to fill in this template**
>
> 1. Fill in section 7 (Environment) once, and section 8 if actions share parameters.
> 2. Add one row per action to the index in section 9.
> 3. Copy the action template in section 10 once per action and fill it in.
> 4. Delete this note and the example action (`S.ORDER.LIST`) when done. Section 6 uses the
>    same example — replace it there with a real action too.
>
> Write keys and action codes **exactly** as the database expects them — they are
> case-sensitive. If something isn't known yet, write `TBD` rather than guessing.

---

## 7. Environment

### 7.1 Connection

| Item                | Value                                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gatekeeper URL      | `https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest`                                                                                           |
| `Source`            | `<SOURCE>`                                                                                                                                                 |
| `Target`            | `<TARGET>`                                                                                                                                                 |
| Credentials used?   | `<Yes / No>`                                                                                                                                               |
| `APILogin`          | `<API_LOGIN>`                                                                                                                                              |
| `APIPassword`       | Stored in `<config key or environment variable name>` — never write the password here                                                                      |
| Default `ViewName`  | `<VIEW_NAME>`                                                                                                                                              |
| Response style      | `<PascalCase (JHeader / JMetaData.Headings / JData rows) or camelCase (jHeader / jData object)>` — decides which rules of sections 2.3, 2.4, 3 and 4 apply |
| Top-level `AppName` | `<APP_NAME, or "not used">` — some environments pass it to the database as the calling application                                                         |

### 7.2 JHeader fields

Every field this environment's database expects in `JsonReq.JHeader`, besides `Source`,
`Target` and the credentials.

| Field                          | Required   | Value                              | Category          |
| ------------------------------ | ---------- | ---------------------------------- | ----------------- |
| `Client`                       | `<Yes/No>` | `<CLIENT>`                         | ENV               |
| `ActionCode`                   | `<Yes/No>` | Copy of the top-level `ActionCode` | ACTION            |
| `ViewName`                     | `<Yes/No>` | Copy of the top-level `ViewName`   | ACTION            |
| `ClientVersion`                | `<Yes/No>` | `<CLIENT_VERSION>`                 | ENV               |
| `APIVersion`                   | `<Yes/No>` | `<API_VERSION>`                    | ENV               |
| `DeviceType`                   | `<Yes/No>` | `<DEVICE_TYPE>`                    | ENV / REQUEST     |
| `DeviceInfo`                   | `<Yes/No>` | Device model, or `""`              | REQUEST           |
| `DeviceID`                     | `<Yes/No>` | Device ID, or `""`                 | REQUEST           |
| `RequestedURL`                 | `<Yes/No>` | `<REQUESTED_URL>`                  | ENV               |
| `Debug`                        | `<Yes/No>` | `"false"`                          | ENV               |
| `GPSLatitude` / `GPSLongitude` | `<Yes/No>` | Caller's location                  | REQUEST           |
| `GPSSpeed` / `GPSBearing`      | `<Yes/No>` | Usually `""`                       | REQUEST           |
| `<OTHER_FIELD>`                | `<Yes/No>` | `<VALUE>`                          | `<ENV / REQUEST>` |

### 7.3 JData constants

Parameters that have the same value in every action that uses them.

| Key     | Value     | Purpose                          |
| ------- | --------- | -------------------------------- |
| `<KEY>` | `<VALUE>` | `<e.g. company / tenant number>` |

---

## 8. Shared parameters

### 8.1 Identity keys

Values returned by the login action that most other actions send back in `JData`. A returned
column and the request key it goes into may be spelled differently — list both.

| Returned by `<LOGIN_ACTION_CODE>` as | Send in `JData` as | Purpose                 |
| ------------------------------------ | ------------------ | ----------------------- |
| `<RESPONSE_COLUMN>`                  | `<JDATA_KEY>`      | `<e.g. user ID>`        |
| `<RESPONSE_COLUMN>`                  | `<JDATA_KEY>`      | `<e.g. account number>` |

### 8.2 Parameter groups (optional)

Sets of keys used together by several actions. An action entry can then say "Identity keys"
or "<GROUP_NAME>" instead of repeating every key.

| Group          | Keys                            |
| -------------- | ------------------------------- |
| Identity keys  | `<KEY_1>`, `<KEY_2>`, `<KEY_3>` |
| `<GROUP_NAME>` | `<KEY_1>`, `<KEY_2>`            |

---

## 9. Action index

One row per action. Details for each are in section 10.

| Action code     | Purpose                                    | Type                                | Required parameters       | Prerequisite          |
| --------------- | ------------------------------------------ | ----------------------------------- | ------------------------- | --------------------- |
| `S.ORDER.LIST`  | List the user's orders, filtered by status | Read                                | Identity keys, `p_STATUS` | `<LOGIN_ACTION_CODE>` |
| `<ACTION_CODE>` | `<what it does, one line>`                 | `<Read / Create / Update / Delete>` | `<keys or groups>`        | `<action code or —>`  |

---

## 10. Actions

### Action template — copy for each action

```markdown
### `<ACTION_CODE>`

**Purpose:** <what the action does, in one or two sentences>
**Type:** <Read / Create / Update / Delete> · **ViewName:** <value, or "default">
**Prerequisite:** <action(s) that must run first and what they provide, or "None">

**Request — JData**

| Key     | Required | Format / allowed values                      | Source                                         | Purpose                    |
| ------- | -------- | -------------------------------------------- | ---------------------------------------------- | -------------------------- |
| `<KEY>` | <Yes/No> | <e.g. string, MM/DD/YYYY, Y/N, OPEN\|CLOSED> | <ENV constant / earlier response / user input> | <what the parameter means> |

**Response — columns (JMetaData.Headings → JData)** — PascalCase environments

| Column key     | Meaning                | Use later as                        |
| -------------- | ---------------------- | ----------------------------------- |
| `<COLUMN_KEY>` | <what the value means> | <JData key in another action, or —> |

**Response — jData** — camelCase environments (use instead of the columns table)

| Field                      | Type                            | Meaning                | Use later as                        |
| -------------------------- | ------------------------------- | ---------------------- | ----------------------------------- |
| `contents`                 | <object / list of objects / {}> | <what it holds>        | —                                   |
| `contents[].<FIELD>`       | <string / number / boolean / …> | <what the value means> | <JData key in another action, or —> |
| `<FIELD next to contents>` | <type>                          | <e.g. total_count>     | —                                   |

**Failures:** <what responseCode 1 means for this action, e.g. "not found", "duplicate">

**Example JData**

{ "<KEY>": "<VALUE>" }

**Notes:** <anything unusual: special ViewName, extra JHeader field, known error messages>
```

---

### `S.ORDER.LIST` — example entry (delete when done)

**Purpose:** Lists the signed-in user's orders, filtered by status.
**Type:** Read · **ViewName:** default
**Prerequisite:** `<LOGIN_ACTION_CODE>` — provides the identity keys.

**Request — JData**

| Key            | Required | Format / allowed values       | Source                     | Purpose                    |
| -------------- | -------- | ----------------------------- | -------------------------- | -------------------------- |
| `p_TENANT_NUM` | Yes      | string                        | ENV constant (7.3)         | Tenant the user belongs to |
| `p_USERID`     | Yes      | string                        | Login response `p_USER_ID` | The signed-in user         |
| `p_STATUS`     | Yes      | `OPEN` \| `CLOSED`            | User input                 | Which orders to list       |
| `p_FROM_DATE`  | No       | `MM/DD/YYYY`, or `""` for all | User input                 | Earliest order date        |

**Response — columns (JMetaData.Headings → JData)**

| Column key     | Meaning      | Use later as                   |
| -------------- | ------------ | ------------------------------ |
| `p_ORD_ID`     | Order number | `p_ORD_ID` in `U.ORDER.CANCEL` |
| `p_ORD_STATUS` | Order status | —                              |
| `p_ORD_TOTAL`  | Order total  | —                              |

**Example JData**

```json
{ "p_TENANT_NUM": "100", "p_USERID": "5001", "p_STATUS": "OPEN", "p_FROM_DATE": "" }
```

**Notes:** Returns an empty `JData` (still `ActionCode` 0) when the user has no matching orders.

---

## 11. Checklist

- [ ] `POST` to `https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest`, `Content-Type: application/json`
- [ ] All five top-level members: `ActionCode`, `ViewName`, `ClientIP`, `JsonReq`, `Notes`
- [ ] `JHeader` has `Source`, `Target`, and every field section 7.2 requires; copies match the top level
- [ ] `JMetaData` is `{}` (camelCase: `{}` or paging `P_PAGE` / `P_LIMIT`)
- [ ] `JData` has every parameter the action lists — PascalCase: strings only, `""` for blanks, no `null`, no extras; camelCase: `P_*` keys with the listed JSON types, `P_ACTION_CODE`, and `P_USER_AUTH_TOKEN` when signed in
- [ ] Response parsed twice
- [ ] PascalCase: success only when `JHeader.ActionCode == 0`; rows mapped by position: `Headings[i]` ↔ `row[i]`
- [ ] camelCase: success only when `jHeader.responseCode === 0`; data read from `jData.contents` and the fields next to it
- [ ] Write actions are not retried blindly
