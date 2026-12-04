Source: https://docs.followupboss.com/reference/inbox-apps-delete-participant

---
updatedAt: 2026-11-10T14:10:16.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Remove Participant

Deletes an Inbox App conversation participant.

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
    "/inboxApps/{inboxAppId}/conversations/{extConversationId}/participants/{participantId}": {
      "delete": {
        "summary": "Remove Participant",
        "description": "Deletes an Inbox App conversation participant.",
        "operationId": "inbox-apps-delete-participant",
        "parameters": [
          {
            "name": "inboxAppId",
            "in": "path",
            "description": "The Inbox App ID sending the message.",
            "schema": {
              "type": "string"
            },
            "required": true
          },
          {
            "name": "extConversationId",
            "in": "path",
            "description": "The unique identifier that references the conversation you are updating.",
            "schema": {
              "type": "string"
            },
            "required": true
          },
          {
            "name": "participantId",
            "in": "path",
            "description": "The participant's ID",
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
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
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
                    "value": "{\n\t\"errorMessage\": \"externalConversationId is required.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "externalConversationId is required."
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
