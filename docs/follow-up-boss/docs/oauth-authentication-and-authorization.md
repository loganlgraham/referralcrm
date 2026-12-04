Source: https://docs.followupboss.com/docs/oauth-authentication-and-authorization

---
updatedAt: 2026-11-10T14:08:50.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Authentication & Authorization

# Step 1: Requesting User Consent

The first step in the OAuth flow is to obtain the User's consent. The requesting application should redirect the FUB User to the following URL to obtain consent:

```
GET https://app.followupboss.com/oauth/authorize
    ?response_type=auth_code
    &client_id=<your_client_id>
    &redirect_uri=<your_redirect_uri>
    &state=<opaque_state_value>
    &prompt=login
```

| Parameter                      | Description                                                                                                                                                                                                                                                                          |
| :----------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **response\_type** *\<string>* | This parameter tells the authorization server which grant to use. Currently, it only supports `response_type=auth_code` for the Authorization Code Grant Flow.                                                                                                                       |
| **client\_id** *\<string>*     | The unique ID, issued by FUB, representing your OAuth Client App.                                                                                                                                                                                                                    |
| **redirect\_uri** *\<string>*  | This is the redirect URL specified when creating your OAuth Client App. After completing the authorization process, FUB will redirect the User to this URL. Be sure to [URL encode](https://developer.mozilla.org/en-US/docs/Glossary/Percent-encoding) the value of this parameter. |
| **state** *\<string>*          | This is an opaque value provided by the requesting system to prevent [CSRF attacks](https://owasp.org/www-community/attacks/csrf) and to maintain the state between requests and callbacks.                                                                                          |
| **prompt** *\<string>*         | This parameter controls the behavior of the user interface during the authorization flow. Currently, it only supports `prompt=login` which will require the User to re-login before authorizing the OAuth Client App.                                                                |

# Step 2: Receiving Authorization Grant

After obtaining consent, FUB will redirect the User back to the provided `redirect_uri` with the following query parameters:

```
GET https://<your_redirect_uri>
    ?response=<approved|denied>
    &code=<auth_code>
    &state=<state_value_from_request>
```

[block:parameters]
{
  "data": {
    "h-0": "Parameter",
    "h-1": "Description",
    "0-0": "**response** _\\<string>_",
    "0-1": "The value for this parameter will be `approved` if the FUB User consented and `denied` if they denied consent.",
    "1-0": "**code** _\\<string>_",
    "1-1": "This is the authorization code (`auth_code`) that will be used by your OAuth Client App to redeem User tokens.  \n_Note: This parameter is omitted when consent is denied._",
    "2-0": "**state** _\\<string>_",
    "2-1": "The value for this parameter will be the same as the `state` value provided when requesting the User's consent."
  },
  "cols": 2,
  "rows": 3,
  "align": [
    "left",
    "left"
  ]
}
[/block]

> 🚧 Consent denied workflow
>
> FUB does not provide any formal recommendations for handling consent denials. The user experience and messaging when a User denies consent is the responsibility of the system acting on behalf of the OAuth Client App.

# Step 3: Exchanging `auth_code` for tokens

Perform the following request to exchange the `auth_code` for tokens:

```
POST https://app.followupboss.com/oauth/token
```

Your request must be Authenticated with [HTTP Basic Authentication](https://en.wikipedia.org/wiki/Basic_access_authentication) over HTTPS. Construct the authentication string by [Base64](https://en.wikipedia.org/wiki/Base64)-encoding your OAuth Client App's Client ID and Secret.

```http http
Authorization: Basic base64("<client_id>:<client_secret>")
```

All parameters must be sent as URL-encoded form data (`application/x-www-form-urlencoded`).

[block:parameters]
{
  "data": {
    "h-0": "Parameter",
    "h-1": "Description",
    "0-0": "**grant_type** _\\<string>_",
    "0-1": "This parameter tells the authorization server the type of grant you are trying to redeem.  \nSupported values:  \n  \n- `authorization_code` (for this Use Case)\n- `refresh_token`",
    "1-0": "**code** _\\<string>_",
    "1-1": "This is the authorization code (`auth_code`) that was provided in the previous response.",
    "2-0": "**redirect_uri** _\\<string>_",
    "2-1": "This is the redirect URL specified when creating your OAuth Client App. We only use this value as an additional verification factor. Be sure to [URL encode](https://developer.mozilla.org/en-US/docs/Glossary/Percent-encoding)  the value of this parameter.",
    "3-0": "**state** _\\<string>_",
    "3-1": "This is an opaque value provided by the requesting system to prevent [CSRF attacks](https://owasp.org/www-community/attacks/csrf)  and to maintain the state between requests and callbacks."
  },
  "cols": 2,
  "rows": 4,
  "align": [
    "left",
    "left"
  ]
}
[/block]

A successful response will include the Access & Refresh tokens representing the FUB User. The [Token Exchange Response](https://docs.followupboss.com/docs/oauth-token-exchange-response) section details the response payload structure for successful and failed responses.

> 🚧 Deprecated GET endpoint
>
> While the previously defined GET endpoint remains available for existing integrations, new integrations and existing integrations wishing to make the switch over should use the POST endpoint instead to follow proper OAuth protocols.
>
> ```
> GET https://app.followupboss.com/oauth/token
>     ?grant_type=auth_code
>     &code=<auth_code>
>     &redirect_uri=<your_redirect_uri>
>     &state=<opaque_state_value>
> ```

# Step 4: Making Authenticated API Requests

🎉 Your OAuth Client App is ready to perform authenticated API Requests against the FUB API.

To perform authenticated requests, your request must be Authenticated with HTTP Bearer/Token Authentication over HTTPS.

```http
Authorization: Bearer <valid_access_token>
```

For a complete list of available endpoints, refer to the [Follow Up Boss API Reference](https://docs.followupboss.com/reference/getting-started)

# Step 5: Refreshing an Access Token

Access Tokens are short-lived tokens (See [Token Lifetimes](https://docs.followupboss.com/docs/oauth-token-lifetimes) to learn more). Perform the following request to obtain a new Access Token:

```
POST https://app.followupboss.com/oauth/token
```

Your request must be Authenticated with [HTTP Basic Authentication](https://en.wikipedia.org/wiki/Basic_access_authentication) over HTTPS. Construct the authentication string by `base64 encoding` your OAuth Client App's Client ID and Secret.

```http
Authorization: Basic base64("<client_id>:<client_secret>")
```

All parameters must be sent as URL-encoded form data (`application/x-www-form-urlencoded`).

[block:parameters]
{
  "data": {
    "h-0": "Parameter",
    "h-1": "Description",
    "0-0": "**grant_type** _\\<string>_",
    "0-1": "This parameter tells the authorization server the type of grant you are trying to redeem.  \nSupported values:  \n  \n- `authorization_code`\n- `refresh_token` (for this Use Case)",
    "1-0": "**refresh_token** _\\<string>_",
    "1-1": "This is the FUB User's refresh token, which will be used to generate a new access token."
  },
  "cols": 2,
  "rows": 2,
  "align": [
    "left",
    "left"
  ]
}
[/block]

A successful response will include the Access & Refresh tokens representing the FUB User. The [Token Exchange Response](https://docs.followupboss.com/docs/oauth-token-exchange-response) section details the response payload structure for successful and failed responses.

> 🚧 Deprecated GET endpoint
>
> While this GET endpoint remains available for existing integrations, new integrations should use the POST endpoint instead.
>
> ```
> GET https://app.followupboss.com/oauth/token
>     ?grant_type=refresh_token
>     &refresh_token=<refresh_token>
> ```

# Step 6: Revoking User Access for an OAuth Client App

Use this endpoint to revoke the authenticated User's Access and Refresh Tokens for the OAuth app associated with the X-System making the request.

Simply use the DELETE method and provide your X-System and X-System-Key in the request header, along with a valid [User Access Token](https://docs.followupboss.com/docs/oauth-authentication-and-authorization#step-4-making-authenticated-api-requests).

```
curl --request DELETE 'https://api.followupboss.com/v1/oauthApps/revokeAccess' \
--header 'Authorization: Basic <valid_access_token>' \
--header 'X-System: <your-registered-x-system-name>' \
--header 'X-System-Key: <your-registered-x-system-key>'
```

Example output from the request

```json
{
  "success": true
}
```

If the OAuth Client App is not connected for the authenticated user, the API will return an error.

```json
{
  "errorMessage": "OAuth application not found or not connected."
}
```

> ❗️ **Revoking access is irreversible**
>
> If the user wants to reconnect the application, they must complete the OAuth authorization flow again
