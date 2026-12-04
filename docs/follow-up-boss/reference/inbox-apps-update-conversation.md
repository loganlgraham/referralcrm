Source: https://docs.followupboss.com/reference/inbox-apps-update-conversation

---
updatedAt: 2026-11-10T14:10:14.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Update Conversation

Updates an Inbox App conversation.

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
    "/inboxApps/{inboxAppId}/conversations/{extConversationId}": {
      "put": {
        "summary": "Update Conversation",
        "description": "Updates an Inbox App conversation.",
        "operationId": "inbox-apps-update-conversation",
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
                  "subject": {
                    "type": "string",
                    "description": "Sets or updates the subject of the conversation if included."
                  },
                  "archived": {
                    "type": "boolean",
                    "description": "Archives or unarchives the conversation if included."
                  },
                  "permanentlyArchived": {
                    "type": "boolean",
                    "description": "Disables replies/notes and does not allow users to un-archive the conversation."
                  },
                  "person": {
                    "type": "object",
                    "description": "Updates the person associated with the conversation. Can only be changed if a Person ID has not been set.",
                    "properties": {
                      "id": {
                        "type": "integer",
                        "description": "The FUB Person ID.",
                        "format": "int32"
                      },
                      "name": {
                        "type": "string",
                        "description": "The person's name if you do not know the person's User ID."
                      },
                      "email": {
                        "type": "string",
                        "description": "The person's name if you do not know the person's User ID."
                      },
                      "phone": {
                        "type": "string",
                        "description": "The person's name if you do not know the person's User ID."
                      }
                    }
                  },
                  "assignedUserId": {
                    "type": "integer",
                    "description": "The User ID to reassign the conversation to. Set to 0 to revert back to the conversation owner.",
                    "format": "int32"
                  },
                  "assignedInboxId": {
                    "type": "integer",
                    "description": "The Team Inbox ID to reassign the conversation to. Set to 0 to revert back to the conversation owner.",
                    "format": "int32"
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
                    "value": "{\n    \"externalConversationId\": \"\",\n    \"created\": \"2024-01-01T12:00:00Z\",\n    \"updated\": \"2024-01-01T12:00:00Z\",\n    \"createdById\": \"John Doe\",\n    \"updatedById\": \"John Doe\",\n    \"ownerUserId\": 1,\n    \"ownerSharedInboxId\": 0,\n    \"assignedUserId\": 0,\n    \"assignedSharedInboxId\": 1,\n    \"subject\": \"A Conversation Subject\",\n    \"archived\": false,\n    \"person\": {\n        \"id\": 1,\n        \"name\": null,\n        \"email\": null,\n        \"phone\": null\n    },\n    \"conversationDeepLinkUrl\": \"https://app.followupboss.com/2/inbox-new/0/inbox/1\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "externalConversationId": {
                      "type": "string",
                      "example": ""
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
                      "type": "string",
                      "example": "John Doe"
                    },
                    "updatedById": {
                      "type": "string",
                      "example": "John Doe"
                    },
                    "ownerUserId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "ownerSharedInboxId": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "assignedUserId": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "assignedSharedInboxId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "subject": {
                      "type": "string",
                      "example": "A Conversation Subject"
                    },
                    "archived": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "person": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "integer",
                          "example": 1,
                          "default": 0
                        },
                        "name": {},
                        "email": {},
                        "phone": {}
                      }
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
                    "value": "{\n\t\"errorMessage\": \"archived must be a boolean.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "archived must be a boolean."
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
