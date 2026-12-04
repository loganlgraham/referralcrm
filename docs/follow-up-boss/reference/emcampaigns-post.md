Source: https://docs.followupboss.com/reference/emcampaigns-post

---
updatedAt: 2026-11-10T14:09:39.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /emCampaigns

Create an email marketing campaign.

Use this endpoint to update Follow Up Boss about a new marketing email created in your system. This could be a one-off email blast or automated drip email.

> ❗️ Unique Origin Fields Required
>
> Both `origin` and `originId` fields together are required to be a unique combination. **These should not be reused to create subsequent campaigns.**

> 🚧 Restricted Access
>
> Only account owners and admins can create email campaigns.

> 🚧 Origin Details
>
> Set the `origin` field with the name of your system and `originId` with your internal ID assigned to the new email campaign.
>
> You will get the `id` field in the response - this is the Follow Up Boss ID of the email campaign that you should **save in your system** as you will need it later to post [email marketing events](emevents-post) - email sends, opens, clicks, bounces and unsubscribes.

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
    "/emCampaigns": {
      "post": {
        "summary": "/emCampaigns",
        "description": "Create an email marketing campaign.",
        "operationId": "emcampaigns-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "origin": {
                    "type": "string",
                    "description": "Name of the email marketing system where this campaign originated from."
                  },
                  "originId": {
                    "type": "string",
                    "description": "Internal ID of the new campaign or email in the origin system."
                  },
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
                    "origin": "Curaytor",
                    "originId": "912",
                    "name": "Can I help",
                    "subject": "Can I help?",
                    "bodyHtml": "I saw you're browsing our website, can I help with..."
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
                    "value": "{\n    \"id\": 102,\n    \"origin\": \"Curaytor\",\n    \"originId\": \"912\",\n    \"name\": \"Can I help\",\n    \"subject\": \"Can I help?\",\n    \"bodyHtml\": \"I saw you're browsing our website, can I help with...\"\n}"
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
                      "example": "Can I help"
                    },
                    "subject": {
                      "type": "string",
                      "example": "Can I help?"
                    },
                    "bodyHtml": {
                      "type": "string",
                      "example": "I saw you're browsing our website, can I help with..."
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
