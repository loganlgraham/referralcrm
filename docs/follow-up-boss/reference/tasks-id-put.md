Source: https://docs.followupboss.com/reference/tasks-id-put

---
updatedAt: 2026-11-10T14:09:46.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /tasks/:id

Update a task.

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
    "/tasks/{id}": {
      "put": {
        "summary": "/tasks/:id",
        "description": "Update a task.",
        "operationId": "tasks-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the task to update.",
            "required": true,
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          }
        ],
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "personId": {
                    "type": "integer",
                    "description": "The id of the person this task is related to.",
                    "format": "int32"
                  },
                  "assignedTo": {
                    "type": "string",
                    "description": "The full name of the agent to assign to this task."
                  },
                  "assignedUserId": {
                    "type": "integer",
                    "description": "The id of the user to assign to this task.",
                    "format": "int32"
                  },
                  "name": {
                    "type": "string",
                    "description": "The name of the task."
                  },
                  "type": {
                    "type": "string",
                    "description": "Type can be one of the following: `Follow Up`, `Call`, `Email`, `Appointment`, `Showing`, `Closing`, `Open House` or `Thank You`",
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
                    "value": "{\n  \"id\": 4066,\n  \"created\": \"2016-12-07T15:50:47Z\",\n  \"updated\": \"2016-12-07T15:50:47Z\",\n  \"completed:\" null,\n  \"createdBy\": \"Gerald Leenerts\",\n  \"updatedBy\": \"Gerald Leenerts\",\n  \"personId\": 15013,\n  \"AssignedTo\": \"Gerald Leenerts\",\n  \"assignedUserId\": 1,\n  \"name\": \"Follow Up\",\n  \"type\": \"Follow Up\",\n  \"isCompleted\": 0,\n  \"dueDate\": null,\n  \"dueDateTime\": null,\n  \"person\": {\n    \"id\": 15013,\n    \"name\": \"William Riker\"\n  }\n}"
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
