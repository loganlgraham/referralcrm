Source: https://docs.followupboss.com/reference/teams-get

---
updatedAt: 2026-11-10T14:10:07.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /teams

Get a list of teams.

> ❗️ Teams Access
>
> Not all plans have access to the teams feature. If you do not have access to teams, this endpoint will return a `200 OK` response with an empty teams list.

> 🚧 Team Icons
>
> In the Follow Up Boss user interface, teams also have a unicode icon associated with them. This is currently **not** available via the API.  Please use the Admin -> Teams user interface in Follow Up Boss to edit team icons.

> 📘 Default Team
>
> The team id of 1 is the default company team and always includes all users in the account.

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
    "/teams": {
      "get": {
        "summary": "/teams",
        "description": "Get a list of teams.",
        "operationId": "teams-get",
        "parameters": [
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
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"teams\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 3,\n    \"next\": null,\n  },\n  \"teams\": [\n    {\n      \"id\": 8,\n      \"name\": \"Palm Beach Team\",\n      \"userIds\": [ 12, 14, 23 ],\n      \"leaderIds\": [ 14 ]\n    },\n    {\n      \"id\": 5,\n      \"name\": \"Orlando Team\",\n      \"userIds\": [ 11, 15 ],\n      \"leaderIds\": [ 11 ]\n    },\n    {\n      \"id\": 1,\n      \"name\": \"Company Team\",\n      \"userIds\": [ 11, 12, 14, 15, 23 ],\n      \"leaderIds\": [ 14 ]\n    }\n  ]\n}\n"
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
