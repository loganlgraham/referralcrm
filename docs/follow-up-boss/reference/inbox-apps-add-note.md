Source: https://docs.followupboss.com/reference/inbox-apps-add-note

---
updatedAt: 2026-11-10T14:10:14.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Add Note

Adds a note to an Inbox App conversation.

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
    "/inboxApps/{inboxAppId}/note": {
      "post": {
        "summary": "Add Note",
        "description": "Adds a note to an Inbox App conversation.",
        "operationId": "inbox-apps-add-note",
        "parameters": [
          {
            "name": "inboxAppId",
            "in": "path",
            "description": "The Inbox App ID adding the note.",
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
                "required": [
                  "externalConversationId",
                  "body",
                  "user"
                ],
                "properties": {
                  "externalConversationId": {
                    "type": "string",
                    "description": "The unique identifier that references the conversation you are adding a note for."
                  },
                  "body": {
                    "type": "string",
                    "description": "The plaintext body of the note."
                  },
                  "user": {
                    "type": "object",
                    "description": "The user adding the note.",
                    "properties": {
                      "id": {
                        "type": "string",
                        "description": "The User ID that is adding the note. Mutually exclusive with other fields."
                      },
                      "name": {
                        "type": "string",
                        "description": "The name of the user that is adding the note, if an ID is not available."
                      },
                      "email": {
                        "type": "string",
                        "description": "The email of the user that is adding the note, if an ID is not available."
                      }
                    }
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
                    "value": "{\n    \"id\": 4,\n    \"created\": \"2024-01-01T12:00:00Z\",\n    \"updated\": \"2024-01-01T12:00:00Z\",\n    \"createdById\": 1,\n    \"updatedById\": 1,\n    \"createdBy\": \"John Doe\",\n    \"updatedBy\": \"John Doe\",\n    \"conversationId\": 1,\n    \"body\": \"An example note.\",\n    \"isHtml\": false,\n    \"type\": \"ConversationNote\",\n    \"conversationDeepLinkUrl\": \"https://app.followupboss.com/2/inbox-new/0/inbox/1\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 4,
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
                    "createdBy": {
                      "type": "string",
                      "example": "John Doe"
                    },
                    "updatedBy": {
                      "type": "string",
                      "example": "John Doe"
                    },
                    "conversationId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "body": {
                      "type": "string",
                      "example": "An example note."
                    },
                    "isHtml": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "type": {
                      "type": "string",
                      "example": "ConversationNote"
                    },
                    "conversationDeepLinkUrl": {
                      "type": "string",
                      "example": "https://app.followupboss.com/2/inbox-new/0/inbox/1"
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
                    "value": "{\n\t\"errorMessage\": \"body is required.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "body is required."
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
