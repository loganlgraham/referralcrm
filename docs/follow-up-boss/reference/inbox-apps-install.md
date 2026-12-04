Source: https://docs.followupboss.com/reference/inbox-apps-install

---
updatedAt: 2026-11-10T14:10:16.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Install Inbox App

Installs your Inbox App for an account.

> 📘 **Learn more about the Inbox Apps Installation Lifecycle**
>
> See our [Installation Lifecycle Guide](https://docs.followupboss.com/docs/inbox-apps-installation-lifecycle) for more information on installing and deactivating Inbox Apps.

> ℹ️ Inbox Apps are only available to integration partners at this time.
>
> Inbox Apps are only available to established integration partners at this time. A self-service option to support individual real estate teams with in-house developers is coming in the future.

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
    "/inboxApps/install": {
      "post": {
        "summary": "Install Inbox App",
        "description": "Installs your Inbox App for an account.",
        "operationId": "inbox-apps-install",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "publishedInboxAppId",
                  "userId",
                  "subscriptionUrl"
                ],
                "properties": {
                  "publishedInboxAppId": {
                    "type": "integer",
                    "description": "Your Published Inbox App ID.",
                    "format": "int32"
                  },
                  "userId": {
                    "type": "integer",
                    "description": "The User ID to scope the Inbox App to, or 0 for account-wide scope.",
                    "format": "int32"
                  },
                  "subscriptionUrl": {
                    "type": "string",
                    "description": "The webhook URL you will receive Inbox App replies at."
                  }
                }
              }
            }
          }
        },
        "responses": {
          "201": {
            "description": "201",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n    \"id\": 1,\n    \"created\": \"2024-01-01T12:00:00Z\",\n    \"updated\": \"2024-01-01T12:00:00Z\",\n    \"createdById\": 1,\n    \"updatedById\": 1,\n    \"status\": 10,\n    \"name\": \"Example Inbox App\",\n    \"publishedInboxAppId\": 1,\n    \"userId\": 1,\n    \"canReply\": true\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2024-01-01T12:00:00Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2024-01-01T12:00:00Z"
                    },
                    "createdById": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "updatedById": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "status": {
                      "type": "integer",
                      "example": 10,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Example Inbox App"
                    },
                    "publishedInboxAppId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "userId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "canReply": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    }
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
                    "value": "{\n  \"errorMessage\": \"publishedInboxAppId is required.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "publishedInboxAppId is required."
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
