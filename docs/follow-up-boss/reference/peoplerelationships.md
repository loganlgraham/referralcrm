Source: https://docs.followupboss.com/reference/peoplerelationships

---
updatedAt: 2026-11-10T14:09:12.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /peopleRelationships

Get relationships between people in Follow Up Boss.

[block:callout]
{
  "type": "info",
  "title": "Relationship information available with /v1/people",
  "body": "If you are already using [`/v1/people`](https://docs.followupboss.com/reference/people-get) , it will include the email addresses and phone numbers of associated relationships. To include relationship information within `/v1/people` , add `relationships` to the `fields` query parameter of `/v1/people`. \n\nThis means for many use cases, `/v1/people` can still be primarily used to gather all pertinent information about a person and their relationships."
}
[/block]

[block:callout]
{
  "type": "info",
  "title": "isPriority",
  "body": "The `isPriority` boolean indicates that the `type` for this relationship is considered a priority for the current industry of the account. For example, `isPriority` is `true` occurs when the `type` indicates a spousal relationship with values such as `wife`, `husband`, `spouse`, etc."
}
[/block]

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
    "/peopleRelationships": {
      "get": {
        "summary": "/peopleRelationships",
        "description": "Get relationships between people in Follow Up Boss.",
        "operationId": "peoplerelationships",
        "parameters": [
          {
            "name": "sort",
            "in": "query",
            "description": "The sort order. Can be one of the following: `id`, `created`, `updated`, `name`, `firstName`, `lastName`, `personId`.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "personId",
            "in": "query",
            "description": "Filter relationships by a person ID.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "name",
            "in": "query",
            "description": "Searches for person with a name like what is given. (e.g., If you search for `drew`, it might return a contact like `Andrew`.)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "firstName",
            "in": "query",
            "description": "Searches for person with a first name like what is given. (e.g., If you search for `drew`, it might return a contact like `Andrew.`)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "lastName",
            "in": "query",
            "description": "Searches for person with a last name like what is given. (e.g., If you search for `drew`, it might return a contact like `Andrew.`)",
            "schema": {
              "type": "string"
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
                    "value": "{\n    \"id\": 423,\n    \"created\": \"2021-02-19T14:12:36Z\",\n    \"updated\": \"2021-02-19T14:12:41Z\",\n    \"createdById\": 41,\n    \"updatedById\": 41,\n    \"personId\": 46977,\n    \"name\": \"Bily Bob\",\n    \"firstName\": \"Billy\",\n    \"lastName\": \"Bob\",\n    \"type\": \"Husband\",\n    \"isPriority\": true,\n    \"emails\": [],\n    \"phones\": [\n        {\n            \"value\": \"5551113333\",\n            \"type\": \"mobile\",\n            \"status\": \"Valid\",\n            \"isPrimary\": 1,\n            \"normalized\": \"5551113333\"\n        }\n    ],\n    \"addresses\": [],\n    \"picture\": null,\n    \"socialData\": []\n},\n{\n    \"id\": 422,\n    \"created\": \"2021-02-19T11:01:31Z\",\n    \"updated\": \"2021-02-19T14:12:18Z\",\n    \"createdById\": 41,\n    \"updatedById\": 41,\n    \"personId\": 44498,\n    \"name\": \"Breanne Sanders\",\n    \"firstName\": \"Breanne\",\n    \"lastName\": \"Sanders\",\n    \"type\": \"\",\n    \"isPriority\": false,\n    \"emails\": [],\n    \"phones\": [\n        {\n            \"value\": \"5551113334\",\n            \"type\": \"mobile\",\n            \"status\": \"Valid\",\n            \"isPrimary\": 1,\n            \"normalized\": \"5551113334\"\n        }\n    ],\n    \"addresses\": [],\n    \"picture\": null,\n    \"socialData\": []\n},"
                  }
                }
              }
            }
          },
          "400": {
            "description": "400",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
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
