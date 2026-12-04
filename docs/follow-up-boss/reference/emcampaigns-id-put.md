Source: https://docs.followupboss.com/reference/emcampaigns-id-put

---
updatedAt: 2026-11-10T14:09:39.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /emCampaigns/:id

Update an email marketing campaign.

Use this endpoint to update Follow Up Boss when a user edits a marketing email in your system (e.g., changing an email subject or body).

This is more relevant for automated drip emails, but it may be applicable to one-off email blasts (e.g., when a user saves an email as a draft and later edits it before sending out).

> 🚧 Restricted Access
>
> Only account owners and admins can update email campaigns.

> 📘 Merge Field Support
>
> You can use [merge fields](merge-fields) in the `subject` and `bodyHtml` fields. Those merge fields will be replaced with their actual values when an email is displayed in Follow Up Boss. If your system uses a different convention for naming merge fields, replace them to match the fields listed above.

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
    "/emCampaigns/{id}": {
      "put": {
        "summary": "/emCampaigns/:id",
        "description": "Update an email marketing campaign.",
        "operationId": "emcampaigns-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "Follow Up Boss ID of the email campaign.",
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
                  "name": {
                    "type": "string",
                    "description": "Name of the email campaign or template."
                  },
                  "subject": {
                    "type": "string",
                    "description": "Email subject line."
                  },
                  "bodyHtml": {
                    "type": "string",
                    "description": "Email body in HTML."
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "name": "How can I help",
                    "subject": "How can I help?",
                    "bodyHtml": "I saw you're browsing our website, how can I help with..."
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
                    "value": "{\n    \"id\": 102,\n    \"origin\": \"Curaytor\",\n    \"originId\": \"912\",\n    \"name\": \"How can I help\",\n    \"subject\": \"How can I help?\",\n    \"bodyHtml\": \"I saw you're browsing our website, how can I help with...\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 102,
                      "default": 0
                    },
                    "origin": {
                      "type": "string",
                      "example": "Curaytor"
                    },
                    "originId": {
                      "type": "string",
                      "example": "912"
                    },
                    "name": {
                      "type": "string",
                      "example": "How can I help"
                    },
                    "subject": {
                      "type": "string",
                      "example": "How can I help?"
                    },
                    "bodyHtml": {
                      "type": "string",
                      "example": "I saw you're browsing our website, how can I help with..."
                    }
                  }
                }
              }
            }
          },
          "400": {
            "description": "400",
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
