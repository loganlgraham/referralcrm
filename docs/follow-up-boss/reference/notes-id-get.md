Source: https://docs.followupboss.com/reference/notes-id-get

---
updatedAt: 2026-11-10T14:09:16.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /notes/:id

Retrieve a note by id.

> 🚧 Additional Note Restrictions
>
> There are two restrictions in place that may prevent you from successfully retrieving a note:
>
> 1. A note was created by a system that restricts further access outside of Follow Up Boss.
> 2. A note was created by a system that contains email content and is restricted for privacy reasons.
>
> In both cases, you may get a `404 Not Found` response despite the note `id` being valid in Follow Up Boss.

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
    "/notes/{id}": {
      "get": {
        "summary": "/notes/:id",
        "description": "Retrieve a note by id.",
        "operationId": "notes-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the note.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          },
          {
            "name": "includeThreadedReplies",
            "in": "query",
            "description": "When set to true, will include threaded replies attached to the note. Replies may include HTML tags in their bodies.",
            "schema": {
              "type": "boolean"
            }
          },
          {
            "name": "includeReactions",
            "in": "query",
            "description": "When set to true, will include the reactions that have been left on the note (as well as the replies if those have also been requested). Reactions are keyed by the emoji reaction. The value is an array of user IDs who have left that reaction.",
            "schema": {
              "type": "boolean"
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
                    "value": "{\n    \"id\": 12345,\n    \"created\": \"2024-01-01T00:00:00Z\",\n    \"updated\": \"2024-01-01T00:00:00Z\",\n    \"createdById\": 1,\n    \"updatedById\": 1,\n    \"createdBy\": \"Mark Hamill\",\n    \"updatedBy\": \"Mark Hamill\",\n    \"personId\": 15,\n    \"showContent\": true,\n    \"subject\": \"\",\n    \"body\": \"Hello team!\",\n    \"type\": \"\",\n    \"isHtml\": false,\n    \"actionPlanId\": null,\n    \"isExternal\": false,\n    \"systemId\": 1,\n    \"systemName\": \"My System\",\n    \"replies\": [\n        {\n          \"id\": 100,\n          \"refId\": 12345,\n          \"refType\": \"Note\",\n          \"createdById\": 1,\n          \"createdBy\": \"Mark Hamill\",\n          \"created\": \"2024-01-01T00:00:00Z\",\n          \"updated\": \"2024-01-01T00:00:00Z\",\n          \"body\": \"Hello world!\",\n          \"starred\": false,\n          \"reactions\": {\n            \"👍\": [5],\n            \"👾\": [2]\n        \t]\n\t\t\t\t},\n        {\n          \"id\": 107,\n          \"refId\": 12345,\n          \"refType\": \"Note\",\n          \"createdById\": 2,\n          \"createdBy\": \"Carrie Fisher\",\n          \"created\": \"2024-01-02T00:00:00Z\",\n          \"updated\": \"2024-01-02T00:00:00Z\",\n          \"body\": \"Greetings!\",\n          \"starred\": false,\n          \"reactions\": {\n            \"😁\": [4, 1, 3],\n            \"👋\": [1]\n        \t]\n\t\t\t\t},\n    ],\n    \"reactions\": {\n        \"🗼\": [3]\n    }\n}"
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
