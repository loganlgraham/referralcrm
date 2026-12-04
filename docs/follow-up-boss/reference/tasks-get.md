Source: https://docs.followupboss.com/reference/tasks-get

---
updatedAt: 2026-11-10T14:09:44.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /tasks

Get a list of tasks.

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
      "get": {
        "summary": "/tasks",
        "description": "Get a list of tasks.",
        "operationId": "tasks-get",
        "parameters": [
          {
            "name": "personId",
            "in": "query",
            "description": "Find tasks by a person's id.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "assignedTo",
            "in": "query",
            "description": "Find tasks assigned to a specific user using their full name.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "assignedUserId",
            "in": "query",
            "description": "Find tasks assigned to a specific user by id.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "name",
            "in": "query",
            "description": "Find tasks where the name is like what you pass in. (e.g., \"world\" would find a task named \"hello world\")",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "type",
            "in": "query",
            "description": "Find tasks by the following types: `Follow Up`, `Call`, `Email`, `Text`, `Appointment`, `Showing`, `Closing`, `Open House` or `Thank You`. (Note: A comma separated list of types is accepted.)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "isCompleted",
            "in": "query",
            "description": "Find tasks that have been completed or not completed.",
            "schema": {
              "type": "boolean"
            }
          },
          {
            "name": "due",
            "in": "query",
            "description": "Find tasks that fall into the following ranges: `today`, `overdue` and `upcoming`.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "dueStart",
            "in": "query",
            "description": "Finds tasks that are due from this time forward.",
            "schema": {
              "type": "string",
              "format": "date-time"
            }
          },
          {
            "name": "dueEnd",
            "in": "query",
            "description": "Find tasks that are due from this time and before.",
            "schema": {
              "type": "string",
              "format": "date-time"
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"tasks\",\n    \"offset\": 0,\n    \"limit\": 1,\n    \"total\": 126\n  },\n  \"tasks\": [\n    {\n      \"id\": 4066,\n      \"created\": \"2016-12-07T15:50:47Z\",\n      \"updated\": \"2016-12-07T15:50:47Z\",\n      \"completed\": \"2017-01-24T17:20:49Z\",\n      \"createdBy\": \"Gerald Leenerts\",\n      \"updatedBy\": \"Gerald Leenerts\",\n      \"personId\": 15013,\n      \"AssignedTo\": \"Gerald Leenerts\",\n      \"assignedUserId\": 1,\n      \"name\": \"Follow Up\",\n      \"type\": \"Follow Up\",\n      \"isCompleted\": 1,\n      \"dueDate\": \"2017-01-31\",\n      \"dueDateTime\": \"2017-01-31T21:00:00Z\",\n      \"externalTaskLink\": null,\n      \"externalCalendarId\": null,\n      \"remindSecondsBefore\": null,\n   \t},\n  ]\n}"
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
