Source: https://docs.followupboss.com/reference/inbox-apps-deactivate

---
updatedAt: 2026-11-10T14:10:17.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Deactivate Inbox App

Deactivates an installation of your Inbox App. Useful when a customer unsubscribes from your service, or requests that you turn off Inbox App functionality for them.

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
    "/inboxApps/{inboxAppId}": {
      "delete": {
        "summary": "Deactivate Inbox App",
        "description": "Deactivates an installation of your Inbox App. Useful when a customer unsubscribes from your service, or requests that you turn off Inbox App functionality for them.",
        "operationId": "inbox-apps-deactivate",
        "parameters": [
          {
            "name": "inboxAppId",
            "in": "path",
            "description": "The Inbox App ID to deactivate.",
            "schema": {
              "type": "string"
            },
            "required": true
          }
        ],
        "responses": {
          "204": {
            "description": "204",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": ""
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
                    "value": "{\n  \"errorMessage\": \"inboxAppId is required.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "inboxAppId is required."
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
