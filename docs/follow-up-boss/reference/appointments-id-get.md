Source: https://docs.followupboss.com/reference/appointments-id-get

---
updatedAt: 2026-11-10T14:09:47.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /appointments/:id

Retrieve an appointment by id.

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
    "/appointments/{id}": {
      "get": {
        "summary": "/appointments/:id",
        "description": "Retrieve an appointment by id.",
        "operationId": "appointments-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the appointment.",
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
                    "value": "{\n   \"id\":123,\n   \"created\":\"2020-05-04T14:45:13Z\",\n   \"updated\":\"2020-05-04T14:45:13Z\",\n   \"createdById\":1,\n   \"updatedById\":1,\n   \"title\":\"Call mom\",\n   \"description\":\"Wish mom a happy Mother's Day\",\n   \"start\":\"2020-05-10T17:00:00Z\",\n   \"end\":\"2020-05-10T18:00:00Z\",\n   \"allDay\":false,\n   \"originFub\":true,\n   \"location\":\"\",\n   \"invitees\":[\n      {\n         \"userId\":1,\n         \"personId\":null,\n         \"name\":\"Tom Minch\",\n         \"email\":\"tom@example.com\",\n         \"picture\":\"https://placekitten.com/408/287\"\n      }\n   ],\n   \"typeId\": null,\n   \"type\": null,\n   \"outcomeId\": null,\n   \"outcome\": null,\n   \"externalEventLink\":null,\n   \"externalCalendarId\":null,\n   \"isEditable\":true,\n   \"detailsVisible\":true\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 123,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2020-05-04T14:45:13Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2020-05-04T14:45:13Z"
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
                    "title": {
                      "type": "string",
                      "example": "Call mom"
                    },
                    "description": {
                      "type": "string",
                      "example": "Wish mom a happy Mother's Day"
                    },
                    "start": {
                      "type": "string",
                      "example": "2020-05-10T17:00:00Z"
                    },
                    "end": {
                      "type": "string",
                      "example": "2020-05-10T18:00:00Z"
                    },
                    "allDay": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "originFub": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "location": {
                      "type": "string",
                      "example": ""
                    },
                    "invitees": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "userId": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "personId": {},
                          "name": {
                            "type": "string",
                            "example": "Tom Minch"
                          },
                          "email": {
                            "type": "string",
                            "example": "tom@example.com"
                          },
                          "picture": {
                            "type": "string",
                            "example": "https://placekitten.com/408/287"
                          }
                        }
                      }
                    },
                    "typeId": {},
                    "type": {},
                    "outcomeId": {},
                    "outcome": {},
                    "externalEventLink": {},
                    "externalCalendarId": {},
                    "isEditable": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "detailsVisible": {
                      "type": "boolean",
                      "example": true,
                      "default": true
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
