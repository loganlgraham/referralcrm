Source: https://docs.followupboss.com/reference/webhooks-post

---
updatedAt: 2026-11-10T14:09:54.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /webhooks

Subscribe to a new webhook.

> 🚧 Restricted Access
>
> Creating new webhooks is restricted to the account owner and registered systems only.

> 📘 Detailed Webhook Guide
>
> For more details and information about webhooks, see the full guide [here](webhooks-guide).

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
    "/webhooks": {
      "post": {
        "summary": "/webhooks",
        "description": "Subscribe to a new webhook.",
        "operationId": "webhooks-post",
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
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "event",
                  "url"
                ],
                "properties": {
                  "event": {
                    "type": "string",
                    "description": "The event the webook responds to. This should be one of the following: `peopleCreated`, `peopleUpdated`, `peopleDeleted`, `peopleTagsCreated`, `peopleStageUpdated`, `peopleRelationshipCreated`,`peopleRelationshipUpdated`,`peopleRelationshipDeleted`, `notesCreated`, `notesUpdated`, `notesDeleted`, `emEventsOpened`, `emEventsClicked`, `emEventsUnsubscribed`, `tasksCreated`, `tasksUpdated`, `tasksDeleted`, `appointmentsCreated`, `appointmentsUpdated`, `appointmentsDeleted`, `textMessagesCreated`, `textMessagesUpdated`, `textMessagesDeleted`, `callsCreated`, `callsUpdated`, `callsDeleted`,  `dealsCreated`, `dealsUpdated`, `dealsDeleted`, `emailsCreated`, `emailsUpdated`, `emailsDeleted`, `eventsCreated`, `stageCreated`, `stageUpdated`, or `stageDeleted`",
                    "enum": [
                      "peopleCreated",
                      "peopleUpdated",
                      "peopleDeleted",
                      "peopleTagsCreated",
                      "peopleStageUpdated",
                      "peopleRelationshipCreated",
                      "peopleRelationshipUpdated",
                      "peopleRelationshipDeleted",
                      "notesCreated",
                      "notesUpdated",
                      "notesDeleted",
                      "emEventsOpened",
                      "emEventsClicked",
                      "emEventsUnsubscribed",
                      "tasksCreated",
                      "tasksUpdated",
                      "tasksDeleted",
                      "appointmentsCreated",
                      "appointmentsUpdated",
                      "appointmentsDeleted",
                      "textMessagesCreated",
                      "textMessagesUpdated",
                      "textMessagesDeleted",
                      "callsCreated",
                      "callsUpdated",
                      "callsDeleted",
                      "dealsCreated",
                      "dealsUpdated",
                      "dealsDeleted",
                      "emailsCreated",
                      "emailsUpdated",
                      "emailsDeleted",
                      "eventsCreated",
                      "stageCreated",
                      "stageUpdated",
                      "stageDeleted"
                    ]
                  },
                  "url": {
                    "type": "string",
                    "description": "The url of the webhook. Must be a secure endpoint (https)."
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "event": "peopleCreated",
                    "url": "https://acmeLeadProvider.com/callbacks/followupboss/peopleCreated"
                  }
                }
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"id\": 1004,\n  \"status\": \"Active\",\n\t\"event\": \"peopleCreated\",\n  \"url\": \"https://acmeLeadProvider.com/callbacks/followupboss/peopleCreated\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 1004,
                      "default": 0
                    },
                    "status": {
                      "type": "string",
                      "example": "Active"
                    },
                    "event": {
                      "type": "string",
                      "example": "peopleCreated"
                    },
                    "url": {
                      "type": "string",
                      "example": "https://acmeLeadProvider.com/callbacks/followupboss/peopleCreated"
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
