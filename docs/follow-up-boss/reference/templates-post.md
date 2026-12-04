Source: https://docs.followupboss.com/reference/templates-post

---
updatedAt: 2026-11-10T14:09:33.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /templates

Create a new email template.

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
    "/templates": {
      "post": {
        "summary": "/templates",
        "description": "Create a new email template.",
        "operationId": "templates-post",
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
                    "description": "The name of the new email template."
                  },
                  "subject": {
                    "type": "string",
                    "description": "The email subject used when this email template is selected."
                  },
                  "body": {
                    "type": "string",
                    "description": "The HTML body of the email template."
                  },
                  "isShared": {
                    "type": "boolean",
                    "description": "Indicates whether this email template should be shared with other users in the same Follow Up Boss account."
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
          "201": {
            "description": "201",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"id\": 526,\n  \"created\": \"2021-06-21T21:23:12Z\",\n  \"updated\": \"2021-06-21T21:23:12Z\",\n  \"createdById\": 15,\n  \"updatedById\": 15,\n  \"name\": \"Beach House promo\",\n  \"imported\": 0,\n  \"isMobile\": 0,\n  \"isShared\": true,\n  \"body\": \"%greeting_time%, %contact_first_name%<br /><br />Check out this beach house: <a href=\\\"https://example.com\\\">https://example.com</a><br /><br />\",\n  \"subject\": \"Check out this beach house!\",\n  \"isEditable\": true,\n  \"isDeletable\": true,\n  \"isShareable\": true,\n  \"actionPlans\": [],\n  \"categories\": []\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 526,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2021-06-21T21:23:12Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2021-06-21T21:23:12Z"
                    },
                    "createdById": {
                      "type": "integer",
                      "example": 15,
                      "default": 0
                    },
                    "updatedById": {
                      "type": "integer",
                      "example": 15,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Beach House promo"
                    },
                    "imported": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "isMobile": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "isShared": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "body": {
                      "type": "string",
                      "example": "%greeting_time%, %contact_first_name%<br /><br />Check out this beach house: <a href=\"https://example.com\">https://example.com</a><br /><br />"
                    },
                    "subject": {
                      "type": "string",
                      "example": "Check out this beach house!"
                    },
                    "isEditable": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "isDeletable": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "isShareable": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "actionPlans": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {}
                      }
                    },
                    "categories": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {}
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
