Source: https://docs.followupboss.com/reference/templates-id-put

---
updatedAt: 2026-11-10T14:09:34.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /templates/:id

Update an email template.

> 📘 Merge Fields
>
> Within templates, we need a way to insert contact data. In Follow Up Boss, these are called these Merge Fields. For more information, see [Merge Fields](https://docs.followupboss.com/reference/merge-fields).

> 🚧 Merge Field Support
>
> Only the `subject` and `body` support Merge Fields.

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
    "/templates/{id}": {
      "put": {
        "summary": "/templates/:id",
        "description": "Update an email template.",
        "operationId": "templates-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the email template.",
            "schema": {
              "type": "string"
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
                  "name",
                  "subject",
                  "body"
                ],
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "The new name for the email template."
                  },
                  "subject": {
                    "type": "string",
                    "description": "The new subject for the email template."
                  },
                  "body": {
                    "type": "string",
                    "description": "The new body for the email template."
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "name": "Beach House promo",
                    "subject": "Check out this beach house!",
                    "body": "%greeting_time%,&nbsp;%contact_first_name%<br><br>Check out this beach house: <a href=\"https://example.com\">https://example.com</a><br><br>",
                    "isShared": true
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
                    "value": "{\n  \"id\": 845,\n  \"name\": \"Beach House promo\",\n  \"subject\": \"Check out this beach house!\",\n  \"body\": \"%greeting_time%,&nbsp;%contact_first_name%<br><br>Check out this beach house: <a href=\\\"https://example.com\\\">https://example.com</a><br><br>\",\n  \"isShared\": true\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 845,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Beach House promo"
                    },
                    "subject": {
                      "type": "string",
                      "example": "Check out this beach house!"
                    },
                    "body": {
                      "type": "string",
                      "example": "%greeting_time%,&nbsp;%contact_first_name%<br><br>Check out this beach house: <a href=\"https://example.com\">https://example.com</a><br><br>"
                    },
                    "isShared": {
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
