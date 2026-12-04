Source: https://docs.followupboss.com/reference/templates-id-get

---
updatedAt: 2026-11-10T14:09:33.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /templates/:id

Retrieve an email template by id, optionally merging fields.

> 📘 Merge Fields
>
> Within templates, we need a way to insert contact data. In Follow Up Boss, these are called these Merge Fields. For more information, see [Merge Fields](https://docs.followupboss.com/reference/merge-fields).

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
      "get": {
        "summary": "/templates/:id",
        "description": "Retrieve an email template by id, optionally merging fields.",
        "operationId": "templates-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the template.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          },
          {
            "name": "mergePersonId",
            "in": "query",
            "description": "When specified, the returned template will have its merge fields filled out with the specified person record and the current user record.",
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
                    "value": "{\n  \"id\": 6,\n  \"created\": \"2014-02-28T08:45:46Z\",\n  \"updated\": \"2014-08-12T17:24:22Z\",\n  \"createdById\": 14,\n  \"updatedById\": 14,\n  \"name\": \"I am here to help\",\n  \"isMobile\": 1,\n  \"isShared\": true,\n  \"body\": \"Hi %contact_first_name%, I am here to help, ...\",\n  \"subject\": \"Your property inquiry from Zillow\",\n  \"isEditable\": true,\n  \"isDeletable\": true,\n  \"actionPlans\": [\n    {\n        \"id\": 1,\n        \"name\": \"Buyers engagement emails\"\n    }\n  ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 6,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2014-02-28T08:45:46Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2014-08-12T17:24:22Z"
                    },
                    "createdById": {
                      "type": "integer",
                      "example": 14,
                      "default": 0
                    },
                    "updatedById": {
                      "type": "integer",
                      "example": 14,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "I am here to help"
                    },
                    "isMobile": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "isShared": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "body": {
                      "type": "string",
                      "example": "Hi %contact_first_name%, I am here to help, ..."
                    },
                    "subject": {
                      "type": "string",
                      "example": "Your property inquiry from Zillow"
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
                    "actionPlans": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "name": {
                            "type": "string",
                            "example": "Buyers engagement emails"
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
