Source: https://docs.followupboss.com/reference/notes-id-put

---
updatedAt: 2026-11-10T14:09:16.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /notes/:id

Edit a note.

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
    "/notes/{id}": {
      "put": {
        "summary": "/notes/:id",
        "description": "Edit a note.",
        "operationId": "notes-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the note to update.",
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
                "properties": {
                  "personId": {
                    "type": "integer",
                    "description": "The ID of a person associated with this note.",
                    "format": "int32"
                  },
                  "subject": {
                    "type": "string",
                    "description": "You can give a note a title or subject using this field."
                  },
                  "body": {
                    "type": "string",
                    "description": "The content of the note."
                  },
                  "isHtml": {
                    "type": "boolean",
                    "description": "If enabled, will render the HTML tags contained within the body on the Follow Up Boss user interface."
                  }
                }
              },
              "examples": {
                "JSON Example": {
                  "value": {
                    "personId": 12235,
                    "subject": "Some note subject",
                    "body": "Plans to sell within the next three months.",
                    "isHtml": 0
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
                    "value": "{\n  \"id\": 1819,\n  \"created\": \"2014-06-19T18:32:26Z\",\n  \"updated\": \"2014-06-19T18:32:26Z\",\n  \"createdBy\": \"Agent White\",\n  \"updatedBy\": \"Agent White\",\n  \"personId\": 12235,\n  \"subject\": \"Some note subject\",\n  \"body\": \"Plans to sell within the next three months.\",\n  \"type\": \"\",\n  \"isHtml\": 0\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 1819,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2014-06-19T18:32:26Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2014-06-19T18:32:26Z"
                    },
                    "createdBy": {
                      "type": "string",
                      "example": "Agent White"
                    },
                    "updatedBy": {
                      "type": "string",
                      "example": "Agent White"
                    },
                    "personId": {
                      "type": "integer",
                      "example": 12235,
                      "default": 0
                    },
                    "subject": {
                      "type": "string",
                      "example": "Some note subject"
                    },
                    "body": {
                      "type": "string",
                      "example": "Plans to sell within the next three months."
                    },
                    "type": {
                      "type": "string",
                      "example": ""
                    },
                    "isHtml": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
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
