Source: https://docs.followupboss.com/reference/view-inbox-app-installations

---
updatedAt: 2026-11-10T14:10:17.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# View Installed Inbox Apps

Lists Inbox App installation(s) and ID(s) for your Published Inbox App on the current FUB account.

> 📘 **Learn more about the Inbox Apps Installation Lifecycle**
>
> See our [Installation Lifecycle Guide](https://docs.followupboss.com/docs/inbox-apps-installation-lifecycle) for more information on installing and deactivating Inbox Apps.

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
    "/inboxApps/installedApps/{publishedInboxAppId}": {
      "get": {
        "summary": "View Installed Inbox Apps",
        "description": "Lists Inbox App installation(s) and ID(s) for your Published Inbox App on the current FUB account.",
        "operationId": "view-inbox-app-installations",
        "parameters": [
          {
            "name": "publishedInboxAppId",
            "in": "path",
            "description": "Your Published Inbox App ID, to display installations of.",
            "schema": {
              "type": "string"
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
                    "value": "{\n  \"inboxApps\": [\n    {\n      \"inboxAppId\": 1,\n      \"userId\": 0,\n      \"created\": \"2025-01-01T12:12:12Z\"\n    },\n    {\n      \"inboxAppId\": 9,\n      \"userId\": 5,\n      \"created\": \"2025-01-01T12:12:12Z\"\n    }\n  ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "inboxApps": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "inboxAppId": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "userId": {
                            "type": "integer",
                            "example": 0,
                            "default": 0
                          },
                          "created": {
                            "type": "string",
                            "example": "2025-01-01T12:12:12Z"
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          "403": {
            "description": "403",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"errorMessage\": \"You do not have permission to view installations for this Published Inbox App.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "You do not have permission to view installations for this Published Inbox App."
                    }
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
