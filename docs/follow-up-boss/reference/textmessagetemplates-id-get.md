Source: https://docs.followupboss.com/reference/textmessagetemplates-id-get

---
updatedAt: 2026-11-10T14:09:36.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /textMessageTemplates/:id

Retrieve a text message template by id.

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
    "/textMessageTemplates/{id}": {
      "get": {
        "summary": "/textMessageTemplates/:id",
        "description": "Retrieve a text message template by id.",
        "operationId": "textmessagetemplates-id-get",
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
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"id\": 110,\n  \"name\": \"Agent > Client + Lender intro\",\n  \"totalSent\": 1,\n  \"totalReplies\": 1,\n  \"message\": \"%lender_first_name% - %contact_first_name% is a client of mine who's going to be buying a property shortly. Can you please take point on getting them pre-approved?\",\n  \"isShared\": true,\n  \"createdBy\": -1,\n  \"isEditable\": true,\n  \"isDeletable\": true,\n  \"isShareable\": false,\n  \"sentPeopleIds\": [\n    34663\n  ],\n  \"actionPlans\": []\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 110,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Agent > Client + Lender intro"
                    },
                    "totalSent": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "totalReplies": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "message": {
                      "type": "string",
                      "example": "%lender_first_name% - %contact_first_name% is a client of mine who's going to be buying a property shortly. Can you please take point on getting them pre-approved?"
                    },
                    "isShared": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "createdBy": {
                      "type": "integer",
                      "example": -1,
                      "default": 0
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
                      "example": false,
                      "default": true
                    },
                    "sentPeopleIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 34663,
                        "default": 0
                      }
                    },
                    "actionPlans": {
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
