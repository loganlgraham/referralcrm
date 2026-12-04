Source: https://docs.followupboss.com/reference/webhookevents-get

---
updatedAt: 2026-11-10T14:09:55.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /webhookEvents/:id

Get a list of events for a given webhook.

> 📘 Detailed Webhook Guide
>
> For more details and information about webhooks, see the full guide [here](webhooks-guide).

> 🚧 Restricted Access
>
> Retrieving webhooks is restricted to the account owner and the associated registered system.

This endpoint will retrieve a list of events that were triggered for a given endpoint for your registered system.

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
    "/webhookEvents/:id": {
      "get": {
        "summary": "/webhookEvents/:id",
        "description": "Get a list of events for a given webhook.",
        "operationId": "webhookevents-get",
        "parameters": [
          {
            "name": "X-System",
            "in": "header",
            "description": "The name of the registered system.",
            "required": true,
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "X-System-Key",
            "in": "header",
            "description": "The key of the registered system.",
            "required": true,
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
                    "value": "{\n  \"id\": \"db36048a6b06d80e7f9d3440233ae915\",\n  \"eventCreated\": \"2016-12-12T18:36:26Z\",\n  \"event\": \"peopleUpdated\",\n  \"resourceIds\": [1234,3422,4343],\n  \"uri\": \"https://api.followupboss.com/v1/people?id=1234,3422,4343\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "string",
                      "example": "db36048a6b06d80e7f9d3440233ae915"
                    },
                    "eventCreated": {
                      "type": "string",
                      "example": "2016-12-12T18:36:26Z"
                    },
                    "event": {
                      "type": "string",
                      "example": "peopleUpdated"
                    },
                    "resourceIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 1234,
                        "default": 0
                      }
                    },
                    "uri": {
                      "type": "string",
                      "example": "https://api.followupboss.com/v1/people?id=1234,3422,4343"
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
