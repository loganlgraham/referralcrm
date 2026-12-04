Source: https://docs.followupboss.com/reference/peoplerelationships-post

---
updatedAt: 2026-11-10T14:09:13.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /peopleRelationships

Create a new relationship for a person.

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
    "/peopleRelationships": {
      "post": {
        "summary": "/peopleRelationships",
        "description": "Create a new relationship for a person.",
        "operationId": "peoplerelationships-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "personId": {
                    "type": "integer",
                    "description": "Person ID this relationship is associated with.",
                    "default": null,
                    "format": "int32"
                  },
                  "firstName": {
                    "type": "string",
                    "description": "The first/given name of the relationship."
                  },
                  "lastName": {
                    "type": "string",
                    "description": "The last/family name of the relationship."
                  },
                  "type": {
                    "type": "string",
                    "description": "The type of relationship, e.g. `Spouse`, `Brother`, `Partner` , etc."
                  },
                  "emails": {
                    "type": "array",
                    "description": "A list of email addresses associated with the relationship. (Specify type and value, `isPrimary` is not expected. The first email in the list will be the primary email address for the relationship.)",
                    "items": {
                      "properties": {
                        "value": {
                          "type": "string",
                          "description": "The email address."
                        },
                        "type": {
                          "type": "string",
                          "description": "The type of email address (e.g., \"work\", \"home\")"
                        },
                        "isPrimary": {
                          "type": "boolean",
                          "description": "Sets whether the email address is the primary address.",
                          "default": false
                        }
                      },
                      "required": [
                        "value"
                      ],
                      "type": "object"
                    }
                  },
                  "phones": {
                    "type": "array",
                    "description": "A list of phone numbers associated with the relationship. (Specify type and value, `isPrimary` is not expected. The first phone in the list will be the primary phone number for the relationship.)",
                    "items": {
                      "properties": {
                        "value": {
                          "type": "string",
                          "description": "The phone number. (e.g., 888-555-1234)"
                        },
                        "isPrimary": {
                          "type": "boolean",
                          "description": "Sets whether this is the primary phone number.",
                          "default": false
                        },
                        "type": {
                          "type": "string",
                          "description": "Type of number (e.g., \"mobile\", \"home\", \"fax\", etc.)"
                        }
                      },
                      "required": [
                        "value"
                      ],
                      "type": "object"
                    }
                  },
                  "addresses": {
                    "type": "array",
                    "description": "A list of addresses associated with the relationship. (This is the address where this person can be contacted, it is not the address of a property this person may be interested in selling or buying).",
                    "items": {
                      "properties": {
                        "type": {
                          "type": "string",
                          "description": "The address type. (e.g., \"home\", \"work\", \"mailing\", \"investment\", etc.)",
                          "default": "home"
                        },
                        "street": {
                          "type": "string",
                          "description": "Street address. (e.g., \"3595 South Higuera St., Suite B\")"
                        },
                        "city": {
                          "type": "string",
                          "description": "City name."
                        },
                        "state": {
                          "type": "string",
                          "description": "Abbreviated state code. (e.g., \"CA\", \"NY\", etc.)"
                        },
                        "code": {
                          "type": "string",
                          "description": "Zipcode. (As a string, not a number.)"
                        },
                        "country": {
                          "type": "string",
                          "description": "Country name. (e.g., \"United States\", \"Japan\", etc.)"
                        }
                      },
                      "type": "object"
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
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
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
