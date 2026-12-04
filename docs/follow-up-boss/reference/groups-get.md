Source: https://docs.followupboss.com/reference/groups-get

---
updatedAt: 2026-11-10T14:10:04.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /groups

List groups.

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
    "/groups": {
      "get": {
        "summary": "/groups",
        "description": "List groups.",
        "operationId": "groups-get",
        "parameters": [
          {
            "name": "type",
            "in": "query",
            "description": "`Agent` groups allow admins and agents and `Lender` groups allow lender role users.",
            "schema": {
              "type": "string",
              "enum": [
                "Agent",
                "Lender"
              ]
            }
          },
          {
            "name": "sort",
            "in": "query",
            "description": "Sorts results based on the provided field name. Prepending the field with a minus sign (-) sorts the results in descending order.",
            "schema": {
              "type": "string",
              "enum": [
                "id",
                "name"
              ]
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"groups\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 41,\n    \"next\": \"eyJzaW5jZUlkIjo1ND0\",\n    \"nextLink\": \"https://api.followupboss.com/v1/groups?next=eyJzaW5jZUlkIjo1ND0\"\n  },\n  \"groups\": [\n    {\n      \"id\": 63,\n      \"name\": \"Eastside\",\n      \"type\": \"Agent\",\n      \"distribution\": \"first-to-claim\",\n      \"defaultUserId\": null,\n      \"defaultPondId\": null,\n      \"defaultGroupId\": null,\n      \"claimWindow\": 900,\n      \"nextRoundRobinUser\": null,\n      \"isPrimary\": false,\n      \"users\": [\n        {\n          \"id\": 199,\n          \"name\": \"Daniel Corkill\",\n          \"firstName\": \"Daniel\",\n          \"lastName\": \"Corkill\",\n          \"role\": \"Broker\",\n          \"pauseLeadDistribution\": true\n        },\n        ...\n      ]\n    },\n    ...\n  ]\n}"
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
