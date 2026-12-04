Source: https://docs.followupboss.com/reference/textmessagetemplates-get

---
updatedAt: 2026-11-10T14:09:35.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /textMessageTemplates

Lists all text message templates.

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
    "/textMessageTemplates": {
      "get": {
        "summary": "/textMessageTemplates",
        "description": "Lists all text message templates.",
        "operationId": "textmessagetemplates-get",
        "parameters": [
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "string",
              "default": "10"
            }
          },
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip before starting to return results.",
            "schema": {
              "type": "string",
              "default": "0"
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"textmessagetemplates\",\n    \"offset\": 0,\n    \"limit\": 2,\n    \"total\": 24,\n    \"next\": \"eyJvZmZzZXQiOjN9\",\n    \"nextLink\": \"https://api.followupboss.com/v1/textMessageTemplates?limit=3&next=eyJvZmZzZXQiOjN9\"\n  },\n  \"textmessagetemplates\": [\n    {\n      \"id\": 110,\n      \"name\": \"Agent > Client + Lender intro\",\n      \"totalSent\": 1,\n      \"totalReplies\": 1,\n      \"message\": \"%lender_first_name% - %contact_first_name% is a client of mine who's going to be buying a property shortly. Can you please take point on getting them pre-approved?\",\n      \"isShared\": true,\n      \"createdBy\": -1,\n      \"isEditable\": true,\n      \"isDeletable\": true,\n      \"isShareable\": false,\n      \"sentPeopleIds\": [\n        34663\n      ],\n      \"actionPlans\": []\n    },\n    {\n      \"id\": 98,\n      \"name\": \"Buyer Appointment\",\n      \"totalSent\": 3,\n      \"totalReplies\": 0,\n      \"message\": \"%contact_first_name%, are you free this week to take a quick tour of a home I picked out for you?\",\n      \"isShared\": true,\n      \"createdBy\": -1,\n      \"isEditable\": true,\n      \"isDeletable\": true,\n      \"isShareable\": false,\n      \"sentPeopleIds\": [\n        39984,\n        40867\n      ],\n      \"actionPlans\": []\n    }\n  ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "_metadata": {
                      "type": "object",
                      "properties": {
                        "collection": {
                          "type": "string",
                          "example": "textmessagetemplates"
                        },
                        "offset": {
                          "type": "integer",
                          "example": 0,
                          "default": 0
                        },
                        "limit": {
                          "type": "integer",
                          "example": 2,
                          "default": 0
                        },
                        "total": {
                          "type": "integer",
                          "example": 24,
                          "default": 0
                        },
                        "next": {
                          "type": "string",
                          "example": "eyJvZmZzZXQiOjN9"
                        },
                        "nextLink": {
                          "type": "string",
                          "example": "https://api.followupboss.com/v1/textMessageTemplates?limit=3&next=eyJvZmZzZXQiOjN9"
                        }
                      }
                    },
                    "textmessagetemplates": {
                      "type": "array",
                      "items": {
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
