# Gatekeeper Actions — <ENVIRONMENT_NAME>

Support file for `API.md`. `API.md` explains how every request and response is structured;
this file lists **this environment's values** and **every action it supports**: the action
code, its purpose, and its parameters.

> **How to fill in this template**
> 1. Fill in section 1 (Environment) once.
> 2. Add one row per action to the index in section 3.
> 3. Copy the action template in section 4 once per action and fill it in.
> 4. Delete this note and the example action (`S.ORDER.LIST`) when done.
>
> Write keys and action codes **exactly** as the database expects them — they are
> case-sensitive. If something isn't known yet, write `TBD` rather than guessing.

---

## 1. Environment

### 1.1 Connection

| Item | Value |
|---|---|
| Gatekeeper URL | `https://elite-dbapi-gatekeeper.vercel.app/DBAPI/ProcessRequest` |
| `Source` | `<SOURCE>` |
| `Target` | `<TARGET>` |
| Credentials used? | `<Yes / No>` |
| `APILogin` | `<API_LOGIN>` |
| `APIPassword` | Stored in `<config key or environment variable name>` — never write the password here |
| Default `ViewName` | `<VIEW_NAME>` |
| Response style | `<PascalCase (JHeader / JMetaData.Headings / JData rows) or camelCase (jHeader / jData object)>` |

### 1.2 JHeader fields

Every field this environment's database expects in `JsonReq.JHeader`, besides `Source`,
`Target` and the credentials.

| Field | Required | Value | Category |
|---|---|---|---|
| `Client` | `<Yes/No>` | `<CLIENT>` | ENV |
| `ActionCode` | `<Yes/No>` | Copy of the top-level `ActionCode` | ACTION |
| `ViewName` | `<Yes/No>` | Copy of the top-level `ViewName` | ACTION |
| `ClientVersion` | `<Yes/No>` | `<CLIENT_VERSION>` | ENV |
| `APIVersion` | `<Yes/No>` | `<API_VERSION>` | ENV |
| `DeviceType` | `<Yes/No>` | `<DEVICE_TYPE>` | ENV / REQUEST |
| `DeviceInfo` | `<Yes/No>` | Device model, or `""` | REQUEST |
| `DeviceID` | `<Yes/No>` | Device ID, or `""` | REQUEST |
| `RequestedURL` | `<Yes/No>` | `<REQUESTED_URL>` | ENV |
| `Debug` | `<Yes/No>` | `"false"` | ENV |
| `GPSLatitude` / `GPSLongitude` | `<Yes/No>` | Caller's location | REQUEST |
| `GPSSpeed` / `GPSBearing` | `<Yes/No>` | Usually `""` | REQUEST |
| `<OTHER_FIELD>` | `<Yes/No>` | `<VALUE>` | `<ENV / REQUEST>` |

### 1.3 JData constants

Parameters that have the same value in every action that uses them.

| Key | Value | Purpose |
|---|---|---|
| `<KEY>` | `<VALUE>` | `<e.g. company / tenant number>` |

---

## 2. Shared parameters

### 2.1 Identity keys

Values returned by the login action that most other actions send back in `JData`. A returned
column and the request key it goes into may be spelled differently — list both.

| Returned by `<LOGIN_ACTION_CODE>` as | Send in `JData` as | Purpose |
|---|---|---|
| `<RESPONSE_COLUMN>` | `<JDATA_KEY>` | `<e.g. user ID>` |
| `<RESPONSE_COLUMN>` | `<JDATA_KEY>` | `<e.g. account number>` |

### 2.2 Parameter groups (optional)

Sets of keys used together by several actions. An action entry can then say "Identity keys"
or "<GROUP_NAME>" instead of repeating every key.

| Group | Keys |
|---|---|
| Identity keys | `<KEY_1>`, `<KEY_2>`, `<KEY_3>` |
| `<GROUP_NAME>` | `<KEY_1>`, `<KEY_2>` |

---

## 3. Action index

One row per action. Details for each are in section 4.

| Action code | Purpose | Type | Required parameters | Prerequisite |
|---|---|---|---|---|
| `S.ORDER.LIST` | List the user's orders, filtered by status | Read | Identity keys, `p_STATUS` | `<LOGIN_ACTION_CODE>` |
| `<ACTION_CODE>` | `<what it does, one line>` | `<Read / Create / Update / Delete>` | `<keys or groups>` | `<action code or —>` |

---

## 4. Actions

### Action template — copy for each action

```markdown
### `<ACTION_CODE>`

**Purpose:** <what the action does, in one or two sentences>
**Type:** <Read / Create / Update / Delete>  ·  **ViewName:** <value, or "default">
**Prerequisite:** <action(s) that must run first and what they provide, or "None">

**Request — JData**

| Key | Required | Format / allowed values | Source | Purpose |
|---|---|---|---|---|
| `<KEY>` | <Yes/No> | <e.g. string, MM/DD/YYYY, Y/N, OPEN\|CLOSED> | <ENV constant / earlier response / user input> | <what the parameter means> |

**Response — columns (JMetaData.Headings → JData)**

| Column key | Meaning | Use later as |
|---|---|---|
| `<COLUMN_KEY>` | <what the value means> | <JData key in another action, or —> |

**Example JData**

{ "<KEY>": "<VALUE>" }

**Notes:** <anything unusual: special ViewName, extra JHeader field, known error messages>
```

---

### `S.ORDER.LIST` — example entry (delete when done)

**Purpose:** Lists the signed-in user's orders, filtered by status.
**Type:** Read  ·  **ViewName:** default
**Prerequisite:** `<LOGIN_ACTION_CODE>` — provides the identity keys.

**Request — JData**

| Key | Required | Format / allowed values | Source | Purpose |
|---|---|---|---|---|
| `p_TENANT_NUM` | Yes | string | ENV constant (1.3) | Tenant the user belongs to |
| `p_USERID` | Yes | string | Login response `p_USER_ID` | The signed-in user |
| `p_STATUS` | Yes | `OPEN` \| `CLOSED` | User input | Which orders to list |
| `p_FROM_DATE` | No | `MM/DD/YYYY`, or `""` for all | User input | Earliest order date |

**Response — columns (JMetaData.Headings → JData)**

| Column key | Meaning | Use later as |
|---|---|---|
| `p_ORD_ID` | Order number | `p_ORD_ID` in `U.ORDER.CANCEL` |
| `p_ORD_STATUS` | Order status | — |
| `p_ORD_TOTAL` | Order total | — |

**Example JData**

```json
{ "p_TENANT_NUM": "100", "p_USERID": "5001", "p_STATUS": "OPEN", "p_FROM_DATE": "" }
```

**Notes:** Returns an empty `JData` (still `ActionCode` 0) when the user has no matching orders.
