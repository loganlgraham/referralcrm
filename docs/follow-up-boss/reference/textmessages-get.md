Source: https://docs.followupboss.com/reference/textmessages-get

---
updatedAt: 2026-11-10T14:09:19.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /textMessages

List text messages for a person or phone number.

> 🚧 Restricted Results
>
> Some text message data is not accessible via API and is only visible within the Follow Up Boss application.

> 📘 Participants
>
> The `participants` field in the response is only present on group texts.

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
      "get": {
        "summary": "/textMessages",
        "description": "List text messages for a person or phone number.",
        "operationId": "textmessages-get",
        "parameters": [
          {
            "name": "personId",
            "in": "query",
            "description": "Filter text messages for a specific person id only.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "toNumber",
            "in": "query",
            "description": "Filter text messages sent to a specific recipient's phone number.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "fromNumber",
            "in": "query",
            "description": "Filter text messages sent from a specific sender's phone number.",
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n    \"_metadata\": {\n        \"collection\": \"textmessages\",\n        \"offset\": 0,\n        \"limit\": 10,\n        \"total\": 1,\n        \"next\": null,\n        \"nextLink\": null\n    },\n    \"textmessages\": [\n        {\n            \"id\": 14,\n            \"created\": \"2020-08-06T21:07:51Z\",\n            \"updated\": \"2020-08-06T21:07:51Z\",\n            \"createdById\": 1,\n            \"updatedById\": 1,\n            \"personId\": 3,\n            \"name\": \"Tom Minch\",\n            \"firstName\": \"Tom\",\n            \"lastName\": \"Minch\",\n            \"picture\": null,\n            \"userId\": 1,\n            \"userName\": \"Steven Wade\",\n            \"status\": \"Received\",\n            \"message\": \"Content is hidden for privacy reasons.\",\n            \"fromNumber\": \"8885551234\",\n            \"toNumber\": \"8885559876\",\n            \"sent\": \"2020-08-06T21:07:51Z\",\n            \"isIncoming\": false,\n            \"archived\": false,\n            \"read\": false,\n            \"sharedInboxId\": 0,\n            \"actionPlanId\": 0,\n            \"groupTextId\": null,\n            \"isExternal\": true,\n            \"externalUrl\": null,\n            \"externalLabel\": null,\n            \"media\": [],\n            \"participants\": [\n              {\n                \"name\": null,\n                \"phone\": \"+12345678900\",\n                \"sender\": true,\n                \"canReply\": false,\n                \"phoneLabel\": \"\",\n                \"type\": \"person\",\n                \"personId\": 0,\n                \"relationshipId\": 0,\n                \"avatar\": null,\n                \"summaryAccessOnly\": false\n              },\n              {\n                \"name\": null,\n                \"phone\": \"+19876543210\",\n                \"sender\": true,\n                \"canReply\": false,\n                \"phoneLabel\": \"\",\n                \"type\": \"person\",\n                \"personId\": 0,\n                \"relationshipId\": 0,\n                \"avatar\": null,\n                \"summaryAccessOnly\": false\n              }\n            ],\n            \"systemName\": \"SwadeBook Pro\"\n        }\n    ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "_metadata": {
                      "type": "object",
                      "properties": {
                        "collection": {
                          "type": "string",
                          "example": "textmessages"
                        },
                        "offset": {
                          "type": "integer",
                          "example": 0,
                          "default": 0
                        },
                        "limit": {
                          "type": "integer",
                          "example": 10,
                          "default": 0
                        },
                        "total": {
                          "type": "integer",
                          "example": 1,
                          "default": 0
                        },
                        "next": {},
                        "nextLink": {}
                      }
                    },
                    "textmessages": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 14,
                            "default": 0
                          },
                          "created": {
                            "type": "string",
                            "example": "2020-08-06T21:07:51Z"
                          },
                          "updated": {
                            "type": "string",
                            "example": "2020-08-06T21:07:51Z"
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
                            "example": 3,
                            "default": 0
                          },
                          "name": {
                            "type": "string",
                            "example": "Tom Minch"
                          },
                          "firstName": {
                            "type": "string",
                            "example": "Tom"
                          },
                          "lastName": {
                            "type": "string",
                            "example": "Minch"
                          },
                          "picture": {},
                          "userId": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "userName": {
                            "type": "string",
                            "example": "Steven Wade"
                          },
                          "status": {
                            "type": "string",
                            "example": "Received"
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
                            "example": "2020-08-06T21:07:51Z"
                          },
                          "isIncoming": {
                            "type": "boolean",
                            "example": false,
                            "default": true
                          },
                          "archived": {
                            "type": "boolean",
                            "example": false,
                            "default": true
                          },
                          "read": {
                            "type": "boolean",
                            "example": false,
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
                          "media": {
                            "type": "array",
                            "items": {
                              "type": "object",
                              "properties": {}
                            }
                          },
                          "participants": {
                            "type": "array",
                            "items": {
                              "type": "object",
                              "properties": {
                                "name": {},
                                "phone": {
                                  "type": "string",
                                  "example": "+12345678900"
                                },
                                "sender": {
                                  "type": "boolean",
                                  "example": true,
                                  "default": true
                                },
                                "canReply": {
                                  "type": "boolean",
                                  "example": false,
                                  "default": true
                                },
                                "phoneLabel": {
                                  "type": "string",
                                  "example": ""
                                },
                                "type": {
                                  "type": "string",
                                  "example": "person"
                                },
                                "personId": {
                                  "type": "integer",
                                  "example": 0,
                                  "default": 0
                                },
                                "relationshipId": {
                                  "type": "integer",
                                  "example": 0,
                                  "default": 0
                                },
                                "avatar": {},
                                "summaryAccessOnly": {
                                  "type": "boolean",
                                  "example": false,
                                  "default": true
                                }
                              }
                            }
                          },
                          "systemName": {
                            "type": "string",
                            "example": "SwadeBook Pro"
                          }
                        }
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
