Source: https://docs.followupboss.com/reference/groups-id-get

---
updatedAt: 2026-11-10T14:10:06.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /groups/:id

Retrieve a group by id.

> 🚧 Accessibility Restrictions
>
> This is not accessible by lender accounts.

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
    "/groups/{id}": {
      "get": {
        "summary": "/groups/:id",
        "description": "Retrieve a group by id.",
        "operationId": "groups-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the group.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"id\": 63,\n  \"name\": \"Eastside\",\n  \"type\": \"Agent\",\n  \"distribution\": \"first-to-claim\",\n  \"defaultUserId\": null,\n  \"defaultPondId\": null,\n  \"defaultGroupId\": null,\n  \"claimWindow\": 900,\n  \"nextRoundRobinUser\": 334,\n  \"isPrimary\": false,\n  \"users\": [\n    {\n      \"id\": 199,\n      \"name\": \"Daniel Corkill\",\n      \"firstName\": \"Daniel\",\n      \"lastName\": \"Corkill\",\n      \"role\": \"Broker\",\n      \"pauseLeadDistribution\": true\n    },\n    ...\n  ]\n}"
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
