Source: https://docs.followupboss.com/reference/users-get

---
updatedAt: 2026-11-10T14:09:21.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /users

Search for users.

> 📘 Calling Information
>
> By default, this endpoint does not return `calling` information about the phone number associated with Follow Up Boss.
>
> In order to retrieve this additional information, use the `fields` argument and include `calling` and any other fields needed from the user object.

> 📘 Role Mapping
>
> Currently, the `role` value in the response will only map to three options: `Agent`, `Broker` and `Lender`. `Broker` is the same as an Owner in the front end of Follow Up Boss if `isOwner` is also `true`, otherwise they are just an Admin.
>
> By utilizing the `teamLeaderOf` results in the response along with the role itself, you can make other connections. For example, if a user is an `Agent` and `teamLeaderOf` contains the id of `1` in the list, that means the user is a Team Leader / ISA Role in Follow Up Boss.

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/users": {
      "get": {
        "summary": "/users",
        "description": "Search for users.",
        "operationId": "users-get",
        "parameters": [
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          },
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip before starting to return results.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
            }
          },
          {
            "name": "sort",
            "in": "query",
            "description": "Field to sort by. (Currently only `id`, `name` and `created` are available.)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "role",
            "in": "query",
            "description": "Find users by a specific role. (e.g., \"Broker\", \"Agent\", \"Lender\")",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "name",
            "in": "query",
            "description": "Find a user by their full name. (Exact matches only, no partial matching available.)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "email",
            "in": "query",
            "description": "Find a user by their email.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "fields",
            "in": "query",
            "description": "Comma separated list of fields (e.g., id,name,calling) to return or use allFields to return all fields (except for calling information, unless included like allFields,calling). <br><br> When using the fields parameter to filter the response, the id field will be included (even when not specified explicitly).",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "includeDeleted",
            "in": "query",
            "description": "Setting this to `true` will include users that have been deleted.",
            "schema": {
              "type": "boolean",
              "default": false
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"users\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 5,\n    \"next\": null,\n    \"nextLink\": null\n  },\n  \"users\": [\n    {\n      \"id\": 1,\n      \"created\": \"2023-03-06T19:48:47Z\",\n      \"updated\": \"2023-04-24T14:38:13Z\",\n      \"name\": \"Jean-Luc Picard\",\n      \"firstName\": \"Jean-Luc\",\n      \"lastName\": \"Picard\",\n      \"email\": \"jeanluc@enterprise.uss\",\n      \"phone\": \"1234567890\",\n      \"role\": \"Captain\",\n      \"status\": \"Active\",\n      \"timezone\": \"America/New_York\",\n      \"beta\": true,\n      \"picture\": [],\n      \"pauseLeadDistribution\": false,\n      \"lastSeenIos\": null,\n      \"lastSeenAndroid\": null,\n      \"lastSeenFub2\": \"2023-04-24T14:38:14Z\",\n      \"canExport\": true,\n      \"canCreateApiKeys\": true,\n      \"isOwner\": true,\n      \"groups\": [\n        {\n          \"id\": 2,\n          \"name\": \"Seller Leads\"\n        },\n        {\n          \"id\": 1,\n          \"name\": \"Team Integration Test\"\n        }\n      ],\n      \"teamIds\": [\n        1\n      ],\n      \"teamLeaderOf\": [],\n      \"leadEmailAddress\": \"cl.integration.test@followupboss.me\"\n    }\n    ...\n  ]\n}"
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
