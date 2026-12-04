Source: https://docs.followupboss.com/reference/textmessages-id-get

---
updatedAt: 2026-11-10T14:09:20.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /textMessages/:id

Retrieve a text message by id.

> 🚧 Restricted Results
>
> Some text message data is not accessible via API and is only visible within the Follow Up Boss application.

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
    "/textMessages/{id}": {
      "get": {
        "summary": "/textMessages/:id",
        "description": "Retrieve a text message by id.",
        "operationId": "textmessages-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the text message record.",
            "schema": {
              "type": "integer",
              "format": "int32"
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
                    "value": "{\n    \"id\": 752,\n    \"created\": \"2020-08-07T20:28:31Z\",\n    \"updated\": \"2020-08-07T20:28:31Z\",\n    \"createdById\": 1,\n    \"updatedById\": 1,\n    \"personId\": 1,\n    \"name\": \"William Riker\",\n    \"firstName\": \"William\",\n    \"lastName\": \"Riker\",\n    \"picture\": null,\n    \"userId\": 1,\n    \"userName\": \"Tom Minch\",\n    \"status\": \"Sent\",\n    \"message\": \"Content is hidden for privacy reasons.\",\n    \"fromNumber\": \"8885551234\",\n    \"toNumber\": \"8885559876\",\n    \"sent\": \"2020-08-07T20:28:31Z\",\n    \"isIncoming\": false,\n    \"archived\": true,\n    \"read\": true,\n    \"sharedInboxId\": 0,\n    \"actionPlanId\": 0,\n    \"groupTextId\": null,\n    \"isExternal\": true,\n    \"externalUrl\": null,\n    \"externalLabel\": null,\n    \"systemId\": null,\n    \"media\": [],\n    \"systemName\": null\n}"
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
                      "example": "Content is hidden for privacy reasons."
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
