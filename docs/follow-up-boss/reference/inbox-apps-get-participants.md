Source: https://docs.followupboss.com/reference/inbox-apps-get-participants

---
updatedAt: 2026-11-10T14:10:15.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Get Participants

Retrieves participants in an Inbox App conversation.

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
      "get": {
        "summary": "Get Participants",
        "description": "Retrieves participants in an Inbox App conversation.",
        "operationId": "inbox-apps-get-participants",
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
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "[\n    {\n        \"id\": 1,\n        \"status\": \"active\",\n        \"userId\": null,\n        \"personId\": null,\n        \"name\": \"John Doe\",\n        \"phone\": \"+14075550123\",\n        \"email\": \"john@example.com\",\n        \"isAutomation\": false\n    },\n    {\n        \"id\": 2,\n        \"status\": \"active\",\n        \"userId\": 1,\n        \"personId\": null,\n        \"name\": null,\n        \"phone\": null,\n        \"email\": null,\n        \"isAutomation\": false\n    },\n    {\n        \"id\": 3,\n        \"status\": \"deleted\",\n        \"userId\": null,\n        \"personId\": 1,\n        \"name\": null,\n        \"phone\": null,\n        \"email\": null,\n        \"isAutomation\": false\n    }\n]"
                  }
                },
                "schema": {
                  "type": "array",
                  "items": {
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
