Source: https://docs.followupboss.com/reference/teaminboxes

---
updatedAt: 2026-11-10T14:10:09.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /teamInboxes

Get a list of Team Inboxes

This endpoint returns a list of shared Team Inboxes for your FUB account, along with their names, IDs, and a list of Users who have access to each Team Inbox.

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
    "/teamInboxes": {
      "get": {
        "summary": "/teamInboxes",
        "description": "Get a list of Team Inboxes",
        "operationId": "teaminboxes",
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n    \"_metadata\": {\n        \"collection\": \"teamInboxes\",\n        \"offset\": 0,\n        \"limit\": 10,\n        \"total\": 2,\n        \"next\": \"abc123\",\n        \"nextLink\": \"https://yourdomain.reclients.com/api/v1/teamInboxes?next=abc123\",\n    },\n    \"teamInboxes\": [\n        {\n            \"id\": 123,\n            \"name\": \"My Team Inbox\",\n            \"users\": [\n                {\n                    \"id\": 111,\n                    \"name\": \"User Name\",\n                    \"firstName\": \"User\",\n                    \"lastName\": \"Name\"\n                }\n            ]\n        },\n      {\n            \"id\": 124,\n            \"name\": \"Another Team Inbox\",\n            \"users\": [\n                {\n                    \"id\": 111,\n                    \"name\": \"User Name\",\n                    \"firstName\": \"User\",\n                    \"lastName\": \"Name\"\n                },\n              {\n                    \"id\": 112,\n                    \"name\": \"Another User\",\n                    \"firstName\": \"Another\",\n                    \"lastName\": \"User\"\n                }\n            ]\n        }\n }"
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
