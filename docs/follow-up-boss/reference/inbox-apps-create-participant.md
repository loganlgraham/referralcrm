Source: https://docs.followupboss.com/reference/inbox-apps-create-participant

---
updatedAt: 2026-11-10T14:10:15.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Add Participant

Adds a participant to an Inbox App conversation.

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
    "/inboxApps/{inboxAppId}/conversations/{extConversationId}/participants": {
      "post": {
        "summary": "Add Participant",
        "description": "Adds a participant to an Inbox App conversation.",
        "operationId": "inbox-apps-create-participant",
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
          }
        ],
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "personId": {
                    "type": "integer",
                    "description": "A FUB Person ID. Mutually exclusive to other fields.",
                    "format": "int32"
                  },
                  "userId": {
                    "type": "integer",
                    "description": "A FUB User ID. Mutually exclusive to other fields.",
                    "format": "int32"
                  },
                  "relationshipId": {
                    "type": "integer",
                    "description": "A FUB Relationship ID. Mutually exclusive to the other ID fields.",
                    "format": "int32"
                  },
                  "name": {
                    "type": "string",
                    "description": "The participant's name if you do not know the participant's Person or User ID."
                  },
                  "email": {
                    "type": "string",
                    "description": "The participant's email address if you do not know the participant's Person or User ID."
                  },
                  "phone": {
                    "type": "string",
                    "description": "The participant's phone number if you do not know the participant's Person or User ID."
                  },
                  "isAutomation": {
                    "type": "boolean",
                    "description": "Whether the participant is an automated system. Defaults to false.",
                    "default": false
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
                    "value": "{\n    \"id\": 1,\n    \"status\": \"active\",\n    \"userId\": null,\n    \"personId\": null,\n    \"name\": \"John Doe\",\n    \"phone\": \"+14075550123\",\n    \"email\": \"john@example.com\",\n    \"isAutomation\": false\n}"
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
                    "status": {
                      "type": "string",
                      "example": "active"
                    },
                    "userId": {},
                    "personId": {},
                    "name": {
                      "type": "string",
                      "example": "John Doe"
                    },
                    "phone": {
                      "type": "string",
                      "example": "+14075550123"
                    },
                    "email": {
                      "type": "string",
                      "example": "john@example.com"
                    },
                    "isAutomation": {
                      "type": "boolean",
                      "example": false,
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
