Source: https://docs.followupboss.com/docs/oauth-token-exchange-response

---
updatedAt: 2026-11-10T14:08:51.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Token Exchange Response

# Success Response

All successful responses (HTTP Status Code `200 Success`) will include `access` and `refresh` tokens.

```json
{
  "access_token": "<string>",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "<string>"
}
```

| Parameter                           | Description                           |
| :---------------------------------- | :------------------------------------ |
| **access\_token** *\<string>*       | Access Token                          |
| **token\_type** *\<string>*         | Access Token Type (Default: `Bearer`) |
| **expires\_in** *\<int>*            | Access Token TTL                      |
| **data.refresh\_token** *\<string>* | Refresh Token                         |

<br />

> 🚧 Legacy Response Format
>
> The response format shown below is only maintained for existing integrations using the deprecated `GET /oauth/token` endpoint. New integrations using the recommended `POST /oauth/token` endpoint will receive the standard OAuth response format described above.
>
> ```json
> {
>   "success": true,
>   "data": {
>     "access_token": "<string>",
>     "token_type": "bearer",
>     "refresh_token": "<string>",
>     "ttl": "<string>",
>     "issued_at": "<string>",
>     "expires_at": "<string>"
>   }
> }
> ```
>
> | Parameter                           | Description                                                                         |
> | :---------------------------------- | :---------------------------------------------------------------------------------- |
> | **success** *\<bool>*               | Boolean value representing the success/failure state of the request                 |
> | **data** *\<object>*                | The data object containing the Access & Refresh tokens, along with their properties |
> | **data.access\_token** *\<string>*  | Access Token                                                                        |
> | **data.token\_type** *\<string>*    | Access Token Type (Default: `bearer`)                                               |
> | **data.refresh\_token** *\<string>* | Refresh Token                                                                       |
> | **data.ttl** *\<string>*            | Access Token TTL                                                                    |
> | **data.issued\_at** *\<string>*     | Access Token issue date in format: `Y-m-d\TH:i:s\Z`                                 |
> | **data.expires\_at** *\<string>*    | Access Token expiry date in format: `Y-m-d\TH:i:s\Z`                                |

<br />

# Error Response

All error responses will contain the following standardized error payload:

```json
{
  "error": "<string>",
  "error_description": "<string>"
}
```

| Parameter                                  | Description                                                                                                                                                                         |
| :----------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **error** *\<string>*                      | A standardized OAuth 2.0 error code. Possible values include: `server_error`, `invalid_client`, `invalid_grant`, `unauthorized_client`, `unsupported_grant_type`, `invalid_request` |
| **error\_description** *\<array\[string]>* | A human-readable message explaining the error in more detail.                                                                                                                       |

<br />

> 🚧 Legacy Response Format
>
> The response format shown below is only maintained for existing integrations using the deprecated `GET /oauth/token` endpoint. New integrations using the recommended `POST /oauth/token` endpoint will receive the standard OAuth response format described above.
>
> ```json
> {
>   "success": false,
>   "errorMessage": "<string>",
>   "errorDetails": "<array[string]>",
>   "errorCode": "<string>"
> }
> ```
>
> | Parameter                            | Description                                                                                                                                                                                              |
> | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
> | **success** *\<bool>*                | Boolean value representing the success/failure state of the request. This will equal `false` for all error responses                                                                                     |
> | **errorMessage** *\<string>*         | A generalized human-readable message describing the error (i.e., `Redirect URI is invalid`,  `Missing required params`,  `Invalid grant type`).                                                          |
> | **errorDetails** *\<array\[string]>* | OPTIONAL. This field contains additional human-readable messages providing further context. For example, when parameters are missing, this property will contain the list of missing parameters.         |
> | **errorCode** *\<string>*            | The `errorCode` property will contain a machine-readable string describing the error. Refer to the [Error Codes](https://docs.followupboss.com/docs/oauth-error-codes) page for a comprehensive list of all possible error code values. |
