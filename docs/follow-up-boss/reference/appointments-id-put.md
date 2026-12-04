Source: https://docs.followupboss.com/reference/appointments-id-put

---
updatedAt: 2026-11-10T14:09:48.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /appointments/:id

Update an appointment.

> 📘 Invitees
>
> The `invitees` argument can contain both [/people](https://docs.followupboss.com/reference/people-get) or [/users](https://docs.followupboss.com/reference/users-get) objects.

> 📘 Appointment Types Outcomes
>
> Appointment Types determine what kind of appointment is being created. See [/appointmentTypes](https://docs.followupboss.com/reference/appointmenttypes-get) for a list of options.
>
> Appointment Outcomes are used to describe what the result is for a particular appointment. See [/appointmentOutcomes](https://docs.followupboss.com/reference/appointmentoutcomes-get) for a list of options.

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
      "put": {
        "summary": "/appointments/:id",
        "description": "Update an appointment.",
        "operationId": "appointments-id-put",
        "parameters": [
          {
            "name": "sendInvitation",
            "in": "query",
            "description": "Send an invitation email to invitees. (Note: If the \"appointment reminders\" is enabled, an SMS reminder will also be sent.)",
            "schema": {
              "type": "boolean",
              "default": false
            }
          },
          {
            "name": "id",
            "in": "path",
            "description": "The id of the appointment to update.",
            "schema": {
              "type": "integer",
              "format": "int32"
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
                  "title",
                  "start",
                  "end"
                ],
                "properties": {
                  "title": {
                    "type": "string",
                    "description": "Title of the appointment."
                  },
                  "description": {
                    "type": "string",
                    "description": "Description of the appointment or event."
                  },
                  "invitees": {
                    "type": "string",
                    "description": "Array of users and/or people to invite to the appointment. (e.g., User object: `{userId: 1, name: \"Tom Minch\"}`, People object: `{personId: \"123\", name: \"John Q Customer\", email: \"johnq@example.com\"}`)",
                    "format": "json"
                  },
                  "allDay": {
                    "type": "boolean",
                    "description": "Sets whether the appointment is an all day event or not.",
                    "default": false
                  },
                  "start": {
                    "type": "string",
                    "description": "The beginning date and time of the appointment (in UTC, also supports time zone suffix)."
                  },
                  "end": {
                    "type": "string",
                    "description": "The ending date and time of the appointment (in UTC, also supports time zone suffix)."
                  },
                  "location": {
                    "type": "string",
                    "description": "The location or address of the appointment."
                  },
                  "typeId": {
                    "type": "integer",
                    "description": "The Follow Up Boss appointment type identifier.",
                    "format": "int32"
                  },
                  "outcomeId": {
                    "type": "integer",
                    "description": "The Follow Up Boss appointment outcome identifier.",
                    "format": "int32"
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
                    "value": "{\n   \"id\":13854,\n   \"created\":\"2020-09-04T15:13:18Z\",\n   \"updated\":\"2020-09-04T15:13:18Z\",\n   \"createdById\":1,\n   \"updatedById\":1,\n   \"title\":\"Lunch\",\n   \"description\":\"Tom and John Q. are having lunch. Gotta try the new \\\"impossible\\\" burger\",\n   \"start\":\"2020-09-04T16:00:00Z\",\n   \"end\":\"2020-09-04T17:00:00Z\",\n   \"allDay\":false,\n   \"originFub\":true,\n   \"location\":\"\",\n   \"invitees\":[\n      {\n         \"userId\":1,\n         \"personId\":null,\n         \"name\":\"Tom Minch\",\n         \"email\":\"tom@example.com\",\n         \"picture\":\"https://placekitten.com/408/287\"\n      },\n      {\n         \"userId\":null,\n         \"personId\":44673,\n         \"name\":\"John Q Customer\",\n         \"email\":\"johnq@example.com\"\n      }\n   ],\n   \"typeId\": 1,\n   \"type\": \"Buyer consultation\",\n   \"outcomeId\": 2,\n   \"outcome\": \"Working with buyers\",\n   \"externalEventLink\":null,\n   \"externalCalendarId\":null,\n   \"isEditable\":true,\n   \"detailsVisible\":true\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 13854,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2020-09-04T15:13:18Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2020-09-04T15:13:18Z"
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
                      "example": "Lunch"
                    },
                    "description": {
                      "type": "string",
                      "example": "Tom and John Q. are having lunch. Gotta try the new \"impossible\" burger"
                    },
                    "start": {
                      "type": "string",
                      "example": "2020-09-04T16:00:00Z"
                    },
                    "end": {
                      "type": "string",
                      "example": "2020-09-04T17:00:00Z"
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
                    "typeId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "type": {
                      "type": "string",
                      "example": "Buyer consultation"
                    },
                    "outcomeId": {
                      "type": "integer",
                      "example": 2,
                      "default": 0
                    },
                    "outcome": {
                      "type": "string",
                      "example": "Working with buyers"
                    },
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
