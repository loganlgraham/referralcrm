Source: https://docs.followupboss.com/reference/notes-post

---
updatedAt: 2026-11-10T14:09:15.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /notes

Add a note.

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
    "/notes": {
      "post": {
        "summary": "/notes",
        "description": "Add a note.",
        "operationId": "notes-post",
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
                    "description": "The ID of a person.",
                    "format": "int32"
                  },
                  "subject": {
                    "type": "string",
                    "description": "Gives a note a title or subject."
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
                    "body": "This is the content of the note",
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
