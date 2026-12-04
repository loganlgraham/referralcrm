Source: https://docs.followupboss.com/reference/webhooks-id-put

---
updatedAt: 2026-11-10T14:09:55.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /webhooks/:id

Update a webhook.

> 🚧 Restricted Access
>
> Updating webhooks is restricted to the account owner and the associated registered system.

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
    "/webhooks/{id}": {
      "put": {
        "summary": "/webhooks/:id",
        "description": "Update a webhook.",
        "operationId": "webhooks-id-put",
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
            "name": "id",
            "in": "path",
            "description": "The id of the webhook.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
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
                "properties": {
                  "event": {
                    "type": "string",
                    "description": "The event the webook responds to. Should be one of the following: `peopleCreated`, `peopleUpdated`, `peopleDeleted`, `notesCreated`, `notesUpdated`, `notesDeleted`, `emEventsOpened`, `emEventsClicked`, `emEventsUnsubscribed`, `tasksCreated`, `tasksUpdated`, `tasksDeleted`, `appointmentsCreated`, `appointmentsUpdated`, `appointmentsDeleted`, `textMessagesCreated`, `textMessagesUpdated`, `textMessagesDeleted`, `callsCreated`, `callsUpdated`, `callsDeleted`, `emailsCreated`, `emailsUpdated`, `emailsDeleted` or `eventsCreated`",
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
                      "eventsCreated"
                    ]
                  },
                  "url": {
                    "type": "string",
                    "description": "The url of the webhook. Must be a secure endpoint (https)."
                  },
                  "status": {
                    "type": "string",
                    "description": "The status of the webhook. Can be `Active` or `Disabled`",
                    "enum": [
                      "Active",
                      "Disabled"
                    ]
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "status": "Disabled",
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
                    "value": "{\n  \"id\": 1004,\n  \"status\": \"Disabled\",\n  \"event\": \"peopleCreated\",\n  \"url\": \"https://acmeLeadProvider.com/callbacks/followupboss/peopleCreated\"\n}"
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
                      "example": "Disabled"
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
