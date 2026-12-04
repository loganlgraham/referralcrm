Source: https://docs.followupboss.com/reference/appointments-get

---
updatedAt: 2026-11-10T14:09:46.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /appointments

Search for appointments.

> 🚧 Restricted Results
>
> It's important to note that this endpoint has a few conditions that determine what is returned:
>
> 1. The appointment has to belong to the person making the request. (i.e., the API key used to authenticate matches with who created the appointment)
> 2. The appointment has to be created in Follow Up Boss. (i.e., not coming from a Google calendar sync)
> 3. The user who created the appointment has to be sharing their calendar.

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
    "/appointments": {
      "get": {
        "summary": "/appointments",
        "description": "Search for appointments.",
        "operationId": "appointments-get",
        "parameters": [
          {
            "name": "personId",
            "in": "query",
            "description": "Find all appointments related to a person. (Note: This can be comma separated list to search multiple users.)",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "userId",
            "in": "query",
            "description": "Find all appointments related to a user by id.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          },
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip before starting to return results.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
            }
          },
          {
            "name": "start",
            "in": "query",
            "description": "Date and time representing the start of a date/time range for which to search (must be combined with the `end` argument).",
            "schema": {
              "type": "string",
              "format": "date"
            }
          },
          {
            "name": "end",
            "in": "query",
            "description": "Date and time representing the end of a date/time range for which to search (must be combined with the `start` argument).",
            "schema": {
              "type": "string",
              "format": "date"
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
                    "value": "{\n    \"_metadata\": {\n        \"collection\": \"appointments\",\n        \"offset\": 0,\n        \"limit\": 10,\n        \"total\": 1,\n        \"next\": null,\n        \"nextLink\": null\n    },\n    \"appointments\": [\n        {\n            \"id\": 123,\n            \"created\": \"2020-05-04T14:45:13Z\",\n            \"updated\": \"2020-05-04T14:45:13Z\",\n            \"createdById\": 1,\n            \"updatedById\": 1,\n            \"title\": \"Call mom\",\n            \"description\": \"Wish mom a happy Mother's Day\",\n            \"start\": \"2020-05-10T17:00:00Z\",\n            \"end\": \"2020-05-10T18:00:00Z\",\n            \"allDay\": false,\n            \"originFub\": true,\n            \"location\": \"\",\n            \"invitees\": [\n                {\n                    \"userId\": 1,\n                    \"personId\": null,\n                    \"name\": \"Tom Minch\",\n                    \"email\": \"tom@example.com\",\n                    \"picture\": \"https://placekitten.com/408/287\"\n                }\n            ],\n            \"typeId\": null,\n            \"type\": null,\n            \"outcomeId\": null,\n            \"outcome\": null,\n            \"externalEventLink\": null,\n            \"externalCalendarId\": null,\n            \"isEditable\": true,\n            \"detailsVisible\": true\n        }\n    ]\n}"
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
                          "example": "appointments"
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
                    "appointments": {
                      "type": "array",
                      "items": {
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
