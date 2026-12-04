Source: https://docs.followupboss.com/reference/inbox-apps-update-message

---
updatedAt: 2026-11-10T14:10:14.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Update Message

Update an Inbox App Message.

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
    "/inboxApps/{inboxAppId}/message": {
      "put": {
        "summary": "Update Message",
        "description": "Update an Inbox App Message.",
        "operationId": "inbox-apps-update-message",
        "parameters": [
          {
            "name": "inboxAppId",
            "in": "path",
            "description": "The Inbox App ID updating the message.",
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
                  "id": {
                    "type": "integer",
                    "description": "FUB ID of the Inbox App Message. Used to identify which message you are updating.",
                    "format": "int32"
                  },
                  "externalMessageId": {
                    "type": "string",
                    "description": "Your unique identifier that represents this message. When provided by itself, it is used to identify which message you are updating. When provided alongside an \"id\", the message will be identified by its ID and the \"externalMessageId\" will be updated."
                  },
                  "deliveryStatus": {
                    "type": "string",
                    "description": "The message's delivery status.",
                    "enum": [
                      "Sent",
                      "Delivered",
                      "Read",
                      "Not Delivered"
                    ]
                  },
                  "deliveryStatusErrorMessage": {
                    "type": "string",
                    "description": "Optional user-facing error message for Not Delivered statuses."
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
                    "value": "{\n    \"id\": 1,\n    \"created\": \"2024-01-01T12:00:00Z\",\n    \"updated\": \"2024-01-01T12:00:00Z\",\n    \"sentAt\": \"2024-01-01T12:00:00Z\",\n    \"deliveryStatus\": \"Not Delivered\",\n    \"deliveryStatusErrorMessage\": \"Recipient has opted out of communications\",\n    \"createdById\": 1,\n    \"updatedById\": 1,\n    \"isIncoming\": true,\n    \"message\": \"An example message.\",\n    \"userId\": 0,\n    \"personId\": 1,\n    \"sender\": {\n        \"personId\": 1,\n        \"name\": \"John Doe\",\n        \"email\": null,\n        \"phone\": null,\n        \"avatar\": null\n    },\n    \"conversationDeepLinkUrl\": \"https://app.followupboss.com/2/inbox-new/0/inbox/1\"\n}"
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
                    "deliveryStatus": {
                      "type": "string",
                      "example": "Not Delivered"
                    },
                    "deliveryStatusErrorMessage": {
                      "type": "string",
                      "example": "Recipient has opted out of communications"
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
                    "isIncoming": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "message": {
                      "type": "string",
                      "example": "An example message."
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
                    "value": "{\n  \"errorMessage\": \"id or externalMessageId is required.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "id or externalMessageId is required."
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
