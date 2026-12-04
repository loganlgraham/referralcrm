Source: https://docs.followupboss.com/reference/inbox-apps-add-system-confirmation-message

---
updatedAt: 2026-11-10T14:10:13.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Add System Confirmation Message

Adds a system confirmation message to an existing or new Inbox App conversation.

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
    "/inboxApps/{inboxAppId}/systemMessage": {
      "post": {
        "summary": "Add System Confirmation Message",
        "description": "Adds a system confirmation message to an existing or new Inbox App conversation.",
        "operationId": "inbox-apps-add-system-confirmation-message",
        "parameters": [
          {
            "name": "inboxAppId",
            "in": "path",
            "description": "The Inbox App ID adding the message.",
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
                  "externalMessageId",
                  "message"
                ],
                "properties": {
                  "externalConversationId": {
                    "type": "string",
                    "description": "A unique identifier that references this conversation."
                  },
                  "externalMessageId": {
                    "type": "string",
                    "description": "A unique identifier that references this message."
                  },
                  "message": {
                    "type": "string",
                    "description": "A plaintext message body."
                  },
                  "type": {
                    "type": "string",
                    "description": "The system confirmation message type.",
                    "enum": [
                      "success",
                      "info",
                      "error"
                    ]
                  },
                  "person": {
                    "type": "object",
                    "description": "The person associated with the conversation. A Person ID is preferred, but name, email, and/or phone are acceptable if the person does not exist in FUB yet. Required on the first message in a conversation.",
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
                  "owner": {
                    "type": "object",
                    "description": "The owner of the conversation. Can be a FUB User or FUB Team Inbox. Required on the first message in a conversation.",
                    "properties": {
                      "userId": {
                        "type": "integer",
                        "description": "The FUB User who this conversation should belong to. The FUB Team Inbox who this conversation should belong to. Mutually exclusive with inboxId.",
                        "format": "int32"
                      },
                      "inboxId": {
                        "type": "string",
                        "description": "The FUB Team Inbox who this conversation should belong to. Mutually exclusive with userId."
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
                    "value": "{\n    \"id\": 1,\n    \"created\": \"2024-01-01T12:00:00Z\",\n    \"updated\": \"2024-01-01T12:00:00Z\",\n    \"sentAt\": \"2024-01-01T12:00:00Z\",\n    \"deliveryStatus\": null,\n    \"deliveryStatusErrorMessage\": null,\n    \"createdById\": 1,\n    \"updatedById\": 1,\n    \"isIncoming\": true,\n    \"message\": \"An example system confirmation message.\",\n    \"isSystem\": true,\n  \t\"systemType\": \"success\",\n\t\t\"userId\": 0,\n    \"personId\": 1,\n    \"sender\": {\n        \"personId\": 1,\n        \"name\": \"John Doe\",\n        \"email\": null,\n        \"phone\": null,\n        \"avatar\": null\n    },\n    \"attachments\": [],\n    \"conversationDeepLinkUrl\": \"https://app.followupboss.com/2/inbox-new/0/inbox/1\"\n}"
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
                    "sentAt": {
                      "type": "string",
                      "example": "2024-01-01T12:00:00Z"
                    },
                    "deliveryStatus": {},
                    "deliveryStatusErrorMessage": {},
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
                    "isIncoming": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "message": {
                      "type": "string",
                      "example": "An example system confirmation message."
                    },
                    "isSystem": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "systemType": {
                      "type": "string",
                      "example": "success"
                    },
                    "userId": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "personId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "sender": {
                      "type": "object",
                      "properties": {
                        "personId": {
                          "type": "integer",
                          "example": 1,
                          "default": 0
                        },
                        "name": {
                          "type": "string",
                          "example": "John Doe"
                        },
                        "email": {},
                        "phone": {},
                        "avatar": {}
                      }
                    },
                    "attachments": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {}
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
                    "value": "{\n    \"errorMessage\": \"type must be one of success, info, error.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "type must be one of success, info, error."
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
