Source: https://docs.followupboss.com/reference/textmessages-post

---
updatedAt: 2026-11-10T14:09:20.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /textMessages

Create a record of an externally sent text message.

> ❗️ Restricted - Registered Systems Only
>
> External systems requesting to hit this endpoint must be registered with Follow Up Boss. To learn more, see the section on [Identification](https://docs.followupboss.com/reference/identification).

Text messages created through the API are recorded as logs only. **No actual text messages are sent.**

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
    "/textMessages": {
      "post": {
        "summary": "/textMessages",
        "description": "Create a record of an externally sent text message.",
        "operationId": "textmessages-post",
        "parameters": [
          {
            "name": "X-System",
            "in": "header",
            "description": "The name of the registered system sending the API request.",
            "required": true,
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "X-System-Key",
            "in": "header",
            "description": "The secret key of the registered system sending the API request.",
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
                "required": [
                  "personId",
                  "message",
                  "toNumber",
                  "fromNumber"
                ],
                "properties": {
                  "personId": {
                    "type": "integer",
                    "description": "The id of the person associated with the text message.",
                    "format": "int32"
                  },
                  "message": {
                    "type": "string",
                    "description": "The body of the text message."
                  },
                  "toNumber": {
                    "type": "string",
                    "description": "The phone number the text message was sent to (e.g., 888-555-1234)."
                  },
                  "fromNumber": {
                    "type": "string",
                    "description": "The phone number the text messages was sent from (e.g., 888-555-9876)."
                  },
                  "isIncoming": {
                    "type": "boolean",
                    "description": "Set whether the text was outgoing to a person or incoming from a person.",
                    "default": false
                  },
                  "externalLabel": {
                    "type": "string",
                    "description": "An optional descriptive text that appears in the byline of the text message record on the person's timeline."
                  },
                  "externalUrl": {
                    "type": "string",
                    "description": "An optional link that will appear in the byline of the text message record in the timeline."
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
                    "value": "{\n    \"id\": 752,\n    \"created\": \"2020-08-07T20:28:31Z\",\n    \"updated\": \"2020-08-07T20:28:31Z\",\n    \"createdById\": 1,\n    \"updatedById\": 1,\n    \"personId\": 1,\n    \"name\": \"William Riker\",\n    \"firstName\": \"William\",\n    \"lastName\": \"Riker\",\n    \"picture\": null,\n    \"userId\": 1,\n    \"userName\": \"Tom Minch\",\n    \"status\": \"Sent\",\n    \"message\": \"Free for coffee?\",\n    \"fromNumber\": \"8885551234\",\n    \"toNumber\": \"8885559876\",\n    \"sent\": \"2020-08-07T20:28:31Z\",\n    \"isIncoming\": false,\n    \"archived\": true,\n    \"read\": true,\n    \"sharedInboxId\": 0,\n    \"actionPlanId\": 0,\n    \"groupTextId\": null,\n    \"isExternal\": true,\n    \"externalUrl\": null,\n    \"externalLabel\": null,\n    \"systemId\": null,\n    \"media\": [],\n    \"systemName\": null\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 752,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2020-08-07T20:28:31Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2020-08-07T20:28:31Z"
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
                    "personId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "William Riker"
                    },
                    "firstName": {
                      "type": "string",
                      "example": "William"
                    },
                    "lastName": {
                      "type": "string",
                      "example": "Riker"
                    },
                    "picture": {},
                    "userId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "userName": {
                      "type": "string",
                      "example": "Tom Minch"
                    },
                    "status": {
                      "type": "string",
                      "example": "Sent"
                    },
                    "message": {
                      "type": "string",
                      "example": "Free for coffee?"
                    },
                    "fromNumber": {
                      "type": "string",
                      "example": "8885551234"
                    },
                    "toNumber": {
                      "type": "string",
                      "example": "8885559876"
                    },
                    "sent": {
                      "type": "string",
                      "example": "2020-08-07T20:28:31Z"
                    },
                    "isIncoming": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "archived": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "read": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "sharedInboxId": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "actionPlanId": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "groupTextId": {},
                    "isExternal": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "externalUrl": {},
                    "externalLabel": {},
                    "systemId": {},
                    "media": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {}
                      }
                    },
                    "systemName": {}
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
