Source: https://docs.followupboss.com/reference/me

---
updatedAt: 2026-11-10T14:09:22.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /me

Retrieve information about the currently authenticated user.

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
    "/me": {
      "get": {
        "summary": "/me",
        "description": "Retrieve information about the currently authenticated user.",
        "operationId": "me",
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"id\": 1,\n  \"name\": \"Gerald Leenerts\",\n  \"role\": \"admin\",\n  \"email\": \"gerald@followupboss.com\",\n  \"phone\": \"(123) 456-7890\",\n  \"timeZone\": \"America/Chicago\",\n  \"signature\": \"<div>Cheers,<br></div><div>-Gerald</div>\",\n  \"rawSignature\": \"<div>Cheers,<br></div><div>-Gerald</div>\",\n  \"apiKey\": \"...\",\n  \"algoliaKey\": \"...\",\n  \"intercomSettings\": {\n    \"app_id\": \"...\",\n    \"created_at\": \"1313236940\",\n    \"user_hash\": \"...\",\n    \"user_id\": \"1234-1\"\n  },\n  \"account\": 1234,\n  \"teamMember\": null,\n  \"beta\": true,\n  \"betaOnly\": false,\n  \"connectedEmail\": {\n    \"email\": \"gerald@followupboss.com\",\n    \"oauthProvider\": \"google\",\n    \"shareEmails\": false,\n    \"imapLeadProcessing\": true,\n    \"hasSmtp\": true\n  },\n  \"leadEmailAddress\": \"gerald@followupboss.me\",\n  \"callingEnabled\": true,\n  \"voicemailEnabled\": false,\n  \"voicemailUrl\": null,\n  \"callingCapabilityToken\": \"\",\n  \"isOwner\": true,\n  \"unreadConversationCount\": 0,\n  \"notifyBy\": \"Email only\",\n  \"features\": [\n    \"action-plans-smtp\",\n    \"call-recording\",\n    \"calling\",\n    \"link-tracking\"\n  ]\n}"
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
                    "name": {
                      "type": "string",
                      "example": "Gerald Leenerts"
                    },
                    "role": {
                      "type": "string",
                      "example": "admin"
                    },
                    "email": {
                      "type": "string",
                      "example": "gerald@followupboss.com"
                    },
                    "phone": {
                      "type": "string",
                      "example": "(123) 456-7890"
                    },
                    "timeZone": {
                      "type": "string",
                      "example": "America/Chicago"
                    },
                    "signature": {
                      "type": "string",
                      "example": "<div>Cheers,<br></div><div>-Gerald</div>"
                    },
                    "rawSignature": {
                      "type": "string",
                      "example": "<div>Cheers,<br></div><div>-Gerald</div>"
                    },
                    "apiKey": {
                      "type": "string",
                      "example": "..."
                    },
                    "algoliaKey": {
                      "type": "string",
                      "example": "..."
                    },
                    "intercomSettings": {
                      "type": "object",
                      "properties": {
                        "app_id": {
                          "type": "string",
                          "example": "..."
                        },
                        "created_at": {
                          "type": "string",
                          "example": "1313236940"
                        },
                        "user_hash": {
                          "type": "string",
                          "example": "..."
                        },
                        "user_id": {
                          "type": "string",
                          "example": "1234-1"
                        }
                      }
                    },
                    "account": {
                      "type": "integer",
                      "example": 1234,
                      "default": 0
                    },
                    "teamMember": {},
                    "beta": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "betaOnly": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "connectedEmail": {
                      "type": "object",
                      "properties": {
                        "email": {
                          "type": "string",
                          "example": "gerald@followupboss.com"
                        },
                        "oauthProvider": {
                          "type": "string",
                          "example": "google"
                        },
                        "shareEmails": {
                          "type": "boolean",
                          "example": false,
                          "default": true
                        },
                        "imapLeadProcessing": {
                          "type": "boolean",
                          "example": true,
                          "default": true
                        },
                        "hasSmtp": {
                          "type": "boolean",
                          "example": true,
                          "default": true
                        }
                      }
                    },
                    "leadEmailAddress": {
                      "type": "string",
                      "example": "gerald@followupboss.me"
                    },
                    "callingEnabled": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "voicemailEnabled": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "voicemailUrl": {},
                    "callingCapabilityToken": {
                      "type": "string",
                      "example": ""
                    },
                    "isOwner": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "unreadConversationCount": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "notifyBy": {
                      "type": "string",
                      "example": "Email only"
                    },
                    "features": {
                      "type": "array",
                      "items": {
                        "type": "string",
                        "example": "action-plans-smtp"
                      }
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
