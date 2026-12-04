Source: https://docs.followupboss.com/reference/tasks-post

---
updatedAt: 2026-11-10T14:09:45.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /tasks

Create a new task.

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
    "/tasks": {
      "post": {
        "summary": "/tasks",
        "description": "Create a new task.",
        "operationId": "tasks-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "personId"
                ],
                "properties": {
                  "personId": {
                    "type": "integer",
                    "description": "The id of the person this task is related to.",
                    "format": "int32"
                  },
                  "assignedTo": {
                    "type": "string",
                    "description": "The full name of the agent to assign this task. (Note: This is required if `assignedUserId` is empty.)"
                  },
                  "assignedUserId": {
                    "type": "integer",
                    "description": "The id of the user to assign to this task. (Note: This is required if `assignedTo` is empty.)",
                    "format": "int32"
                  },
                  "name": {
                    "type": "string",
                    "description": "The name of the task."
                  },
                  "type": {
                    "type": "string",
                    "description": "Type can be one of the following: `Follow Up`, `Call`, `Text`, `Email`, `Appointment`, `Showing`, `Closing`, `Open House` or `Thank You`",
                    "enum": [
                      "Follow Up",
                      "Call",
                      "Text",
                      "Email",
                      "Appointment",
                      "Showing",
                      "Closing",
                      "Open House",
                      "Thank You"
                    ]
                  },
                  "isCompleted": {
                    "type": "boolean",
                    "description": "Sets whether the task is completed or not."
                  },
                  "dueDate": {
                    "type": "string",
                    "description": "Due date for this task in YYYY-MM-DD format.",
                    "format": "date"
                  },
                  "dueDateTime": {
                    "type": "string",
                    "description": "Due date for this task with a time included that also supports timezone suffixes. (e.g., 2004-11-16T03:00:00 -05:00)",
                    "format": "date"
                  },
                  "remindSecondsBefore": {
                    "type": "integer",
                    "description": "Set a reminder for the task to be sent via email and desktop notification. This is only available for tasks with a due time set.",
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
                    "value": "{\n  \"id\": 4066,\n  \"created\": \"2016-12-07T15:50:47Z\",\n  \"updated\": \"2016-12-07T15:50:47Z\",\n  \"createdBy\": \"Gerald Leenerts\",\n  \"updatedBy\": \"Gerald Leenerts\",\n  \"personId\": 15013,\n  \"AssignedTo\": \"Gerald Leenerts\",\n  \"assignedUserId\": 1,\n  \"name\": \"Follow Up\",\n  \"type\": \"Follow Up\",\n  \"isCompleted\": 0,\n  \"dueDate\": null,\n  \"dueDateTime\": null,\n  \"completed\": null,\n  \"person\": {\n    \"id\": 15013,\n    \"name\": \"William Riker\"\n  }\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 4066,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2016-12-07T15:50:47Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2016-12-07T15:50:47Z"
                    },
                    "createdBy": {
                      "type": "string",
                      "example": "Gerald Leenerts"
                    },
                    "updatedBy": {
                      "type": "string",
                      "example": "Gerald Leenerts"
                    },
                    "personId": {
                      "type": "integer",
                      "example": 15013,
                      "default": 0
                    },
                    "AssignedTo": {
                      "type": "string",
                      "example": "Gerald Leenerts"
                    },
                    "assignedUserId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Follow Up"
                    },
                    "type": {
                      "type": "string",
                      "example": "Follow Up"
                    },
                    "isCompleted": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "dueDate": {},
                    "dueDateTime": {},
                    "completed": {},
                    "person": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "integer",
                          "example": 15013,
                          "default": 0
                        },
                        "name": {
                          "type": "string",
                          "example": "William Riker"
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
