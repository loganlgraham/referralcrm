Source: https://docs.followupboss.com/reference/tasks-id-get

---
updatedAt: 2026-11-10T14:09:45.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /tasks/:id

Get a task by id.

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
      "get": {
        "summary": "/tasks/:id",
        "description": "Get a task by id.",
        "operationId": "tasks-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the task to get.",
            "required": true,
            "schema": {
              "type": "integer",
              "format": "int32"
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
                    "value": "{\n  \"id\": 4066,\n  \"created\": \"2016-12-07T15:50:47Z\",\n  \"updated\": \"2016-12-07T15:50:47Z\",\n  \"completed\": null,\n  \"createdBy\": \"Gerald Leenerts\",\n  \"updatedBy\": \"Gerald Leenerts\",\n  \"personId\": 15013,\n  \"AssignedTo\": \"Gerald Leenerts\",\n  \"assignedUserId\": 1,\n  \"name\": \"Follow Up\",\n  \"type\": \"Follow Up\",\n  \"isCompleted\": 0,\n  \"dueDate\": null,\n  \"dueDateTime\": null,\n  \"person\": {\n    \"id\": 15013,\n    \"name\": \"William Riker\"\n  }\n}"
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
                    "completed": {},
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
