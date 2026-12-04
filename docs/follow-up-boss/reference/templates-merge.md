Source: https://docs.followupboss.com/reference/templates-merge

---
updatedAt: 2026-11-10T14:09:34.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /templates/merge

Merge an email template with multiple recipients.

If you are merging an email sent to multiple recipients, you can include their details in the "recipients" field.  This field should have a "to" field with all the recipients from the To: email field.  You can include "cc", "bcc", and "from" keys as well, but they're currently not used.

The "recipients.to" field should be an array of recipients, with each entry containing the email address of that recipient, and optionally their name.

The first recipient in this list which matches either the Person ID or one of their relationships will be used for all %contact\_\*% merge fields.  The %contact\_rels\_first\_name% field will return the list of first names.

For example, with the request body below you would get:

* %contact\_name% is replaced with "Bob Alvarez"
* %contact\_rels\_first\_name% is replaced with "Bob, Alice and Carol"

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
    "/templates/merge": {
      "post": {
        "summary": "/templates/merge",
        "description": "Merge an email template with multiple recipients.",
        "operationId": "templates-merge",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "templateId": {
                    "type": "integer",
                    "description": "The ID of the email template.",
                    "format": "int32"
                  },
                  "mergePersonId": {
                    "type": "integer",
                    "description": "Person ID to use for merge fields like %contact_name%.",
                    "format": "int32"
                  },
                  "recipients": {
                    "type": "object",
                    "description": "List of recipients in the To: field of this email.",
                    "properties": {
                      "to": {
                        "type": "array",
                        "items": {
                          "properties": {
                            "name": {
                              "type": "string"
                            },
                            "email": {
                              "type": "string"
                            }
                          },
                          "type": "object"
                        }
                      }
                    }
                  }
                }
              },
              "examples": {
                "Example request body": {
                  "value": {
                    "templateId": 31,
                    "mergePersonId": 1213,
                    "recipients": {
                      "to": [
                        {
                          "name": "Bob Alvarez",
                          "email": "bob@example.com"
                        },
                        {
                          "name": "Alice Alvarez",
                          "email": "alice@example.com"
                        },
                        {
                          "name": "Carol Alvarez",
                          "email": "carol@example.com"
                        },
                        {
                          "email": "other@example.com"
                        }
                      ]
                    }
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
                    "value": "{\n  \"id\": 6,\n  \"created\": \"2014-02-28T08:45:46Z\",\n  \"updated\": \"2021-08-15T17:24:22Z\",\n  \"createdById\": 14,\n  \"updatedById\": 14,\n  \"name\": \"I am here to help\",\n  \"isMobile\": 1,\n  \"isShared\": true,\n  \"body\": \"Hi Bob, I am here to help, ...\",\n  \"subject\": \"Your property inquiry from Zillow\",\n  \"isEditable\": true,\n  \"isDeletable\": true\n}"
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
                      "example": "2021-08-15T17:24:22Z"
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
                      "example": "Hi Bob, I am here to help, ..."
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
