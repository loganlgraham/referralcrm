Source: https://docs.followupboss.com/reference/inbox-apps-add-message

---
updatedAt: 2026-11-10T14:10:13.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Add Message

Adds a message to an existing or new Inbox App conversation.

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
      "post": {
        "summary": "Add Message",
        "description": "Adds a message to an existing or new Inbox App conversation.",
        "operationId": "inbox-apps-add-message",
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
                  "message",
                  "isIncoming",
                  "sender"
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
                  "replyToExternalMessageId": {
                    "type": "string",
                    "description": "If this message is a reply to a previous message, specify the external message ID of the message being replied to."
                  },
                  "sentAt": {
                    "type": "string",
                    "description": "The timestamp the message was delivered at in ISO8601 UTC format. Defaults to current time if omitted.",
                    "format": "date"
                  },
                  "subject": {
                    "type": "string",
                    "description": "Sets or updates the subject of the conversation."
                  },
                  "message": {
                    "type": "string",
                    "description": "A plaintext message body."
                  },
                  "isIncoming": {
                    "type": "boolean",
                    "description": "Indicates if the message was incoming to your system."
                  },
                  "sender": {
                    "type": "object",
                    "description": "Who sent the message. Can be a FUB User, a FUB Person, or an unrelated entity such as an AI bot.",
                    "properties": {
                      "userId": {
                        "type": "integer",
                        "description": "A FUB User ID. Mutually exclusive to other IDs.",
                        "format": "int32"
                      },
                      "personId": {
                        "type": "integer",
                        "description": "A FUB Person ID. Mutually exclusive to other IDs.",
                        "format": "int32"
                      },
                      "relationshipId": {
                        "type": "integer",
                        "description": "A FUB Relationship ID. Mutually exclusive to the other ID fields.",
                        "format": "int32"
                      },
                      "participantId": {
                        "type": "integer",
                        "description": "The ID of a conversation participant returned when adding the sender. Mutually exclusive to other IDs.",
                        "format": "int32"
                      },
                      "name": {
                        "type": "string",
                        "description": "The sender's name if you do not know the sender's User or Person ID."
                      },
                      "email": {
                        "type": "string",
                        "description": "The sender's email if you do not know the sender's User or Person ID."
                      },
                      "phone": {
                        "type": "string",
                        "description": "The sender's name if you do not know the sender's User or Person ID."
                      }
                    }
                  },
                  "isAutomation": {
                    "type": "boolean",
                    "description": "Whether the sender is an automated system. Defaults to false.",
                    "default": false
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
                  },
                  "attachments": {
                    "type": "array",
                    "items": {
                      "properties": {
                        "filename": {
                          "type": "string",
                          "description": "The attachment's filename (for example, \"house.jpg\")"
                        },
                        "url": {
                          "type": "string",
                          "description": "The URL to the attachment. Must have a TTL of at least 20 minutes to allow adequate time for FUB to process and download the attachment."
                        }
                      },
                      "type": "object"
                    }
                  },
                  "richObjects": {
                    "type": "array",
                    "description": "List of Rich Object URLs.",
                    "items": {
                      "type": "string"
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
                    "value": "{\n    \"id\": 1,\n    \"created\": \"2024-01-01T12:00:00Z\",\n    \"updated\": \"2024-01-01T12:00:00Z\",\n    \"sentAt\": \"2024-01-01T12:00:00Z\",\n    \"deliveryStatus\": null,\n    \"deliveryStatusErrorMessage\": null,\n    \"createdById\": 1,\n    \"updatedById\": 1,\n    \"isIncoming\": true,\n    \"message\": \"An example message.\",\n    \"userId\": 0,\n    \"personId\": 1,\n    \"sender\": {\n        \"personId\": 1,\n        \"name\": \"John Doe\",\n        \"email\": null,\n        \"phone\": null,\n        \"avatar\": null\n    },\n    \"attachments\": [\n        {\n            \"filename\": \"example-2.jpg\",\n            \"url\": \"https://followupboss.test/example-2.jpg\",\n        },\n        {\n            \"filename\": \"document-1.pdf\",\n            \"url\": \"https://followupboss.test/example.pdf\",\n        }\n    ],\n    \"conversationDeepLinkUrl\": \"https://app.followupboss.com/2/inbox-new/0/inbox/1\"\n}"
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
                    "value": "{\n    \"errorMessage\": \"isIncoming must be a boolean.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "isIncoming must be a boolean."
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
