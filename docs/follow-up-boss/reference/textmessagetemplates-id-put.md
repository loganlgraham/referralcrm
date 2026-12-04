Source: https://docs.followupboss.com/reference/textmessagetemplates-id-put

---
updatedAt: 2026-11-10T14:09:36.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /textMessageTemplates/:id

Update a text message template.

> 📘 Merge Info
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
      "put": {
        "summary": "/textMessageTemplates/:id",
        "description": "Update a text message template.",
        "operationId": "textmessagetemplates-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the text message template to update.",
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
                  "message"
                ],
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "The name of your text message template."
                  },
                  "message": {
                    "type": "string",
                    "description": "The body of your text message template."
                  },
                  "isShared": {
                    "type": "boolean",
                    "description": "Set to true if this template should be shared with other users in the same Follow Up Boss account."
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "name": "Beach House promo",
                    "message": "%greeting_time%, %contact_first_name%\n\nCheck out this beach house: https://example.com",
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
                    "value": "{\n  \"id\": 182,\n  \"name\": \"Beach House promo\",\n  \"totalSent\": 0,\n  \"totalReplies\": 0,\n  \"message\": \"%greeting_time%, %contact_first_name%\\n\\nCheck out this beach house: https://example.com\",\n  \"isShared\": true,\n  \"createdBy\": 15,\n  \"isEditable\": true,\n  \"isShareable\": true,\n  \"isDeletable\": true,\n  \"categories\": [],\n  \"sentPeopleCount\": 0,\n  \"actionPlans\": [],\n  \"effectivenessScore\": null,\n  \"windowedSent\": 0,\n  \"windowedReplies\": 0,\n  \"windowedOptOutRate\": null,\n  \"totalOptOutRate\": null\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 182,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Beach House promo"
                    },
                    "totalSent": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "totalReplies": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "message": {
                      "type": "string",
                      "example": "%greeting_time%, %contact_first_name%\n\nCheck out this beach house: https://example.com"
                    },
                    "isShared": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "createdBy": {
                      "type": "integer",
                      "example": 15,
                      "default": 0
                    },
                    "isEditable": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "isShareable": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "isDeletable": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "categories": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {}
                      }
                    },
                    "sentPeopleCount": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "actionPlans": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {}
                      }
                    },
                    "effectivenessScore": {},
                    "windowedSent": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "windowedReplies": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "windowedOptOutRate": {},
                    "totalOptOutRate": {}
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
